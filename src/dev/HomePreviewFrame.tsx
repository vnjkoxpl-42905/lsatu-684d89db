import { type ReactNode } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { StudentHeader } from "@/components/student693/StudentHeader";
import { StudentDesign, TeacherDesign } from "@/components/student693/StudentDesign";
import { Toolbar, ToolbarScope, type Tool } from "@/components/student693/Toolbar";
import "@/components/classroom/classroom.css";
import "@/components/student693/student.css";
import "@/components/student693/surfaces.css";

function previewDestination(path: string) {
  toast.message("Sample preview", { description: "Opens " + path + " in the classroom." });
}

/** Use the classroom frame and layout providers without mounting live inbox or roster queries. */
export function HomePreviewFrame({ teacher = false, children }: { teacher?: boolean; children: (open: typeof previewDestination) => ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const routes = teacher
    ? [["home", "Home"], ["workspace", "Teacher Workspace"], ["students", "Students"], ["practice", "Practice"], ["whiteboard", "Whiteboard"]]
    : [["home", "Home"], ["my-work", "My Work"], ["practice", "Practice"], ["analytics", "Analytics"], ["library", "Library"], ["schedule", "Schedule"]];
  const items = routes.map(([id, label]) => ({ id, label, active: id === "home", onClick: () => previewDestination(label) }));
  const tools: Omit<Tool, "tip">[] = [
    teacher ? { id: "assign", title: "Assign work", icon: "sheet" } : { id: "notes", title: "Notes", icon: "notes" },
    ...(teacher ? [{ id: "students", title: "Students", icon: "students" as const }] : []),
    { id: "messages", title: "Messages", icon: "messages", count: teacher ? 3 : 1 },
    { id: "calendar", title: "Calendar", icon: "schedule" },
  ];
  return <TeacherDesign.Provider value={teacher}>
    <StudentDesign.Provider value={!teacher}>
      <ToolbarScope>
      <div className="classroom-root classroom-root-home" data-teacher693={teacher ? "" : undefined} data-student693={teacher ? undefined : ""}>
        <aside className="classroom-sidebar">
          <StudentHeader teacher={teacher} name={teacher ? "Joshua" : "Alex"} items={items} index={[]}
            reading chat drill notesAllowed={false} unread={teacher ? 3 : 1}
            dark={theme === "dark"} onTheme={toggleTheme} onSignOut={() => previewDestination("Sign out")}
            bell={<button aria-label="Notifications" onClick={() => previewDestination("Notifications")}><Bell size={17} /></button>}
            go={previewDestination} />
          <Toolbar actorId={teacher ? "teacher-preview" : "student-preview"} go={previewDestination}
            tools={tools.map(tool => ({ ...tool, tip: tool.title, onPress: () => previewDestination(tool.title) }))}
            lead={{ id: "messages", word: "Messages" }} />
        </aside>
        <main className="classroom-stage">
          <div className="classroom-column">{children(previewDestination)}</div>
        </main>
      </div>
      </ToolbarScope>
    </StudentDesign.Provider>
  </TeacherDesign.Provider>;
}
