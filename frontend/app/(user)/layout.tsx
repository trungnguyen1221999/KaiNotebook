// Shared shell for every signed-in "user" route (dashboard/* and notebooks/[id]).
// Each of those already renders its own chrome (dashboard/layout.tsx's header, the
// notebook workspace's own frame), so this layout is a plain passthrough today —
// it's the place to add cross-cutting user-area concerns later.
export default function UserLayout({ children }: { children: React.ReactNode }) {
  return children;
}
