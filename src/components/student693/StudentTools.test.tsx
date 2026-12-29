import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createPage, listPages } from "@/lib/journalService";
import { quickNoteSource } from "@/components/my-work/personalNotes";
import { openStudentTool } from "./openTool";
import { StudentTools } from "./StudentTools";

const schedule = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/lib/journalService", () => ({ createPage: vi.fn(), listPages: vi.fn() }));
vi.mock("@/components/inbox/TeacherConversation", () => ({ TeacherConversation: ({actorId}: {actorId:string}) => <p>Thread for {actorId}</p> }));
vi.mock("@/hooks/useStudentSchedule", () => ({ useStudentSchedule: () => schedule.value }));
vi.mock("@/hooks/useStudentBooking", () => ({ useStudentBooking: () => ({}), useOpenTimes: () => ({}) }));
const go = vi.fn();
// The panel loads on first open. Load it once here, so no test is timing the import.
beforeAll(async () => { await import("./SchedulePanel"); }, 60_000);
function toolbar({path="/classroom", chat=true, unread=0, actorId="a", scheduleOn=true} = {}) {
  return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
    <MemoryRouter initialEntries={[path]}>
      <button type="button">Elsewhere</button>
      <StudentTools actorId={actorId} go={go} chat={chat} schedule={scheduleOn} unread={unread} />
    </MemoryRouter>
  </QueryClientProvider>);
}
function setup(actorId="a") {
  // The notebook has not answered yet, so each test decides what is in the cache.
  vi.mocked(listPages).mockReturnValue(new Promise(() => {}));
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={["/practice/drills?section=rc&start=1&saved=other"]}>
      <StudentTools actorId={actorId} go={go} chat schedule />
    </MemoryRouter>
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", {name:/^Notes/}));
  return { client, view, input: screen.getByRole("textbox", {name:"New note"}) };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  sessionStorage.removeItem("lsatu.quicknote.a");
  sessionStorage.removeItem("lsatu.quicknote.b");
  localStorage.removeItem("lsatu.toolbar.position.a");
});

describe("Quick note", () => {
  it("stores one confirmed note with a safe source, updates the correct cache and opens the exact page", async () => {
    const {client,input} = setup();
    const key = ["my-work","student-notes","a"];
    client.setQueryData(key,[{id:"old"}]);
    const note = {id:"abc/123", user_id:"a", title:"Contrast"};
    vi.mocked(createPage).mockResolvedValue(note as Awaited<ReturnType<typeof createPage>>);
    fireEvent.change(input,{target:{value:"Contrast\nLook for the exception."}});
    fireEvent.keyDown(input, {key:"Enter",ctrlKey:true});
    fireEvent.keyDown(input, {key:"Enter",ctrlKey:true});
    expect(await screen.findByText("Saved to Personal notes")).toHaveAttribute("role","status");
    expect(createPage).toHaveBeenCalledTimes(1);
    expect(createPage).toHaveBeenCalledWith(expect.objectContaining({
      expectedOwnerId:"a",title:"Contrast",properties:{origin:"my_work_note",quickNote:true,source:"/practice/drills?section=rc"}
    }));
    expect(client.getQueryData(key)).toEqual([note,{id:"old"}]);
    expect(sessionStorage.getItem("lsatu.quicknote.a")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Open note"}));
    expect(go).toHaveBeenCalledWith("/my-work/notes?view=mine&note=abc%2F123");
  });

  it("keeps drafts separate after a failed save and refuses to confirm a different owner", async () => {
    const {view,input}=setup();
    expect(within(screen.getByRole("dialog",{name:"Notes"})).queryByText("Messages")).toBeNull();
    fireEvent.change(input,{target:{value:"Follow up"}});
    vi.mocked(createPage).mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByText("Save note"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your notes");
    expect(input).toHaveValue("Follow up");
    view.unmount();
    const other=setup("b");
    expect(other.input).toHaveValue("");
    other.view.unmount();
    const again=setup();
    expect(again.input).toHaveValue("Follow up");
    vi.mocked(createPage).mockResolvedValueOnce({user_id:"b",id:"x"} as Awaited<ReturnType<typeof createPage>>);
    fireEvent.click(screen.getByText("Save note"));
    await screen.findByRole("alert");
    expect(again.input).toHaveValue("Follow up");
    expect(go).not.toHaveBeenCalled();
  });

  it("does not lose a newer draft or seed an incomplete notebook when an earlier request completes", async () => {
    let finish!: () => void;
    const {client,input,view}=setup();
    vi.mocked(createPage).mockImplementationOnce(()=>new Promise(resolve=>{
      finish=()=>resolve({id:"one", user_id:"a"} as Awaited<ReturnType<typeof createPage>>);
    }));
    fireEvent.change(input,{target:{value:"First"}});
    fireEvent.click(screen.getByText("Save note"));
    await waitFor(()=>expect(createPage).toHaveBeenCalledOnce());
    view.unmount();
    sessionStorage.setItem("lsatu.quicknote.a","newer");
    await act(async()=>finish());
    expect(sessionStorage.getItem("lsatu.quicknote.a")).toBe("newer");
    expect(client.getQueryData(["my-work","student-notes","a"])).toBeUndefined();
  });

  it("rejects external, unknown and action links",()=>{
    expect(quickNoteSource("//example.com")).toBeUndefined();
    expect(quickNoteSource("/drill?start=1")).toBeUndefined();
    expect(quickNoteSource("/inbox?thread=private")?.href).toBe("/inbox");
    expect(quickNoteSource("/practice/drills?section=lr&start=1")?.href).toBe("/practice/drills?section=lr");
  });
});

describe("Toolbar popups", () => {
  const page = (id:string, more:Record<string,unknown>={}) => ({id, user_id:"a", type:"doc", title:id, body:null, is_archived:false, updated_at:"2026-12-0"+id.length+"T12:00:00Z", ...more});

  it("reads saved notes in the same popup as the writing box and shows only this account's", async () => {
    vi.mocked(listPages).mockResolvedValue([page("a"),page("bb"),page("ccc",{is_archived:true}),page("dddd",{user_id:"b"})] as never);
    toolbar();
    fireEvent.click(screen.getByRole("button",{name:"Notes"}));
    const panel = within(screen.getByRole("dialog",{name:"Notes"}));
    const rows = await panel.findAllByRole("listitem");
    expect(rows.map(row=>row.querySelector("strong")?.textContent)).toEqual(["bb","a"]);
    fireEvent.click(within(rows[0]).getByRole("button",{expanded:false}));
    fireEvent.click(within(rows[0]).getByRole("button",{name:"Edit this note"}));
    expect(go).toHaveBeenCalledWith("/my-work/notes?view=mine&note=bb");
  });

  it("offers a retry when saved notes fail, without blocking a new note", async () => {
    vi.mocked(listPages).mockRejectedValueOnce(new Error("offline")).mockResolvedValue([page("a")] as never);
    toolbar();
    fireEvent.click(screen.getByRole("button",{name:"Notes"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your saved notes did not load.");
    expect(screen.getByRole("textbox",{name:"New note"})).toBeEnabled();
    fireEvent.click(screen.getByRole("button",{name:"Try again"}));
    expect(await screen.findAllByRole("listitem")).toHaveLength(1);
  });

  it("opens messages over the page, returns focus on Escape and links to the full inbox", async () => {
    toolbar({unread:2});
    const button = screen.getByRole("button",{name:"Messages, 2 unread"});
    button.focus();
    fireEvent.click(button);
    expect(await screen.findByText("Thread for a")).toBeInTheDocument();
    const panel = screen.getByRole("dialog",{name:"Messages"});
    expect(panel).toHaveFocus();
    expect(go).not.toHaveBeenCalled();
    fireEvent.keyDown(panel,{key:"Escape"});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button",{name:"Full inbox"}));
    expect(go).toHaveBeenCalledWith("/inbox");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens from elsewhere on the page and gives focus back there", async () => {
    toolbar();
    const from = screen.getByRole("button",{name:"Elsewhere"});
    from.focus();
    let answered = false;
    act(()=>{ answered = openStudentTool("messages"); });
    expect(answered).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:"Close messages"}));
    expect(from).toHaveFocus();
  });

  it("leaves the inbox page alone, so one conversation is never open twice", () => {
    toolbar({path:"/inbox"});
    expect(screen.queryByRole("button",{name:/^Messages/})).toBeNull();
    let answered = true;
    act(()=>{ answered = openStudentTool("messages"); });
    expect(answered).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not answer for a tool this student cannot use, or when there is no toolbar", () => {
    const view = toolbar({chat:false,scheduleOn:false});
    act(()=>{ expect(openStudentTool("messages")).toBe(false); expect(openStudentTool("schedule")).toBe(false); });
    view.unmount();
    expect(openStudentTool("notes")).toBe(false);
  });

  it("shows the next session, one row per assignment, and links to the full schedule", async () => {
    const day = (n:number) => { const d=new Date(); d.setDate(d.getDate()+n); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"); };
    const entry = (key:string,kind:string,n:number,more={}) => ({key,id:key.split("@")[0],kind,title:key.split("@")[0],dateKey:day(n),startsAt:day(n)+"T16:00:00",allDay:false,status:null,...more});
    schedule.value = {failed:[],loading:false,loadingSessions:false,entries:[
      entry("Old drill","assignment",-2), entry("Section 2@1","assignment",1), entry("Section 2@2","assignment",2),
      entry("Lesson","session",3,{meetUrl:"https://meet.example.test/x"}), entry("Finished","task",1,{status:"completed"}),
    ]};
    toolbar();
    fireEvent.click(screen.getByRole("button",{name:"Schedule"}));
    const panel = within(await screen.findByRole("dialog",{name:"Schedule"}));
    expect(await panel.findByRole("link",{name:"Join Meet"})).toHaveAttribute("href","https://meet.example.test/x");
    expect(panel.getAllByRole("listitem")).toHaveLength(1);
    expect(panel.getByRole("listitem")).toHaveTextContent("Section 2");
    fireEvent.click(panel.getByRole("button",{name:"Full schedule"}));
    expect(go).toHaveBeenCalledWith("/schedule");
  });

  it("does not claim nothing is booked when sessions failed to load", async () => {
    const retry = vi.fn();
    schedule.value = {failed:[{name:"sessions",on:true,retry}],loading:false,loadingSessions:false,entries:[]};
    toolbar();
    fireEvent.click(screen.getByRole("button",{name:"Schedule"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your sessions did not load.");
    expect(screen.queryByText("Nothing booked")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Try again"}));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("starts beside the page on a computer, and a saved spot wins over that", () => {
    const wide = vi.spyOn(window,"matchMedia").mockImplementation(query => ({matches:query.includes("941px"),media:query,addEventListener:()=>{},removeEventListener:()=>{}}) as unknown as MediaQueryList);
    const dock = () => screen.getByRole("group",{name:"Quick actions"}).getAttribute("data-rest");
    try {
      const first = toolbar();
      expect(dock()).toBe("right");
      first.unmount();
      localStorage.setItem("lsatu.toolbar.position.a",JSON.stringify({dock:"left",x:0,y:.4}));
      toolbar();
      expect(dock()).toBe("left");
    } finally { wide.mockRestore(); }
  });

  it("minimizes to one named action and never calls itself Tools", () => {
    toolbar();
    const size = screen.getByRole("button",{name:"Minimize toolbar"});
    size.focus();
    fireEvent.click(size);
    expect(size).toHaveAccessibleName("Show all quick actions");
    expect(size).toHaveAttribute("aria-expanded","false");
    expect(size).toHaveFocus();
    const bar = screen.getByRole("group",{name:"Quick actions"});
    expect(within(bar).getAllByRole("button")).toHaveLength(2);
    expect(bar).toHaveTextContent(/^Write a note$/);
    fireEvent.click(size);
    expect(within(bar).getByRole("button",{name:"Schedule"})).toBeInTheDocument();
  });

  it("puts a new message first when minimized, opens it, and goes back to minimized after", async () => {
    toolbar({unread:12});
    fireEvent.click(screen.getByRole("button",{name:"Minimize toolbar"}));
    const waiting = screen.getByRole("button",{name:"9+ new messages"});
    fireEvent.click(waiting);
    expect(await screen.findByText("Thread for a")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Close messages"}));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button",{name:"9+ new messages"})).toHaveFocus();
  });

  it("says one message, not one messages, and mentions a note left unsaved", () => {
    const view = toolbar({unread:1});
    fireEvent.click(screen.getByRole("button",{name:"Minimize toolbar"}));
    expect(screen.getByRole("button",{name:"1 new message"})).toBeInTheDocument();
    view.unmount();
    sessionStorage.setItem("lsatu.quicknote.a",JSON.stringify({text:"half a thought",path:""}));
    toolbar();
    fireEvent.click(screen.getByRole("button",{name:"Minimize toolbar"}));
    expect(screen.getByRole("button",{name:"Unsaved note"})).toBeInTheDocument();
  });

  it("measures the page without its scrollbar, so the bar never sits under it", () => {
    const width = vi.spyOn(document.documentElement,"clientWidth","get").mockReturnValue(1425);
    try {
      toolbar();
      expect(screen.getByRole("group",{name:"Quick actions"}).style.getPropertyValue("--page")).toBe("1425px");
    } finally { width.mockRestore(); }
  });

  it("steps through the spots with the arrow keys", () => {
    toolbar();
    const bar = screen.getByRole("group",{name:"Quick actions"}), grip = screen.getByRole("button",{name:"Move toolbar"});
    expect(bar).toHaveAttribute("data-rest","bottom");
    fireEvent.keyDown(grip,{key:"ArrowLeft"});
    expect(bar).toHaveAttribute("data-rest","bottom");
    fireEvent.keyDown(grip,{key:"ArrowLeft"});
    expect(bar).toHaveAttribute("data-rest","left");
    fireEvent.keyDown(grip,{key:"ArrowRight"});
    expect(bar).toHaveAttribute("data-rest","bottom");
  });

  it("moves to the spot picked on the drawing and remembers it for this account", () => {
    const view = toolbar();
    const grip = screen.getByRole("button",{name:"Move toolbar"});
    fireEvent.click(grip);
    const picker = within(screen.getByRole("group",{name:"Toolbar position"}));
    expect(picker.getByRole("button",{pressed:true})).toHaveAccessibleName("Bottom middle");
    expect(picker.getAllByRole("button")).toHaveLength(5);
    fireEvent.click(picker.getByRole("button",{name:"Right side"}));
    expect(screen.queryByRole("group",{name:"Toolbar position"})).toBeNull();
    expect(grip).toHaveFocus();
    expect(screen.getByRole("group",{name:"Quick actions"})).toHaveAttribute("data-rest","right");
    view.unmount();
    toolbar();
    expect(screen.getByRole("group",{name:"Quick actions"})).toHaveAttribute("data-rest","right");
    fireEvent.click(screen.getByRole("button",{name:"Move toolbar"}));
    expect(screen.getByRole("button",{pressed:true})).toHaveAccessibleName("Right side");
  });
});
