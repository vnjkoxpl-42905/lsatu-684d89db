import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPage } from "@/lib/journalService";
import { quickNoteSource } from "@/components/my-work/personalNotes";
import { StudentTools } from "./StudentTools";

vi.mock("@/lib/journalService", () => ({ createPage: vi.fn() }));
const go = vi.fn();
function setup(actorId="a") {
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={["/practice/drills?section=rc&start=1&saved=other"]}>
      <StudentTools actorId={actorId} go={go} chat schedule />
    </MemoryRouter>
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", {name:"Quick note"}));
  return { client, view, input: screen.getByRole("textbox", {name:"Quick note"}) };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  sessionStorage.removeItem("lsatu.quicknote.a");
  sessionStorage.removeItem("lsatu.quicknote.b");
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
    expect(await screen.findByRole("status")).toHaveTextContent("Saved to Personal notes");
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
    expect(within(screen.getByRole("region",{name:"Quick note"})).queryByText("Messages")).toBeNull();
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
