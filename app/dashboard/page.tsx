import { redirect } from "next/navigation";

// The old dashboard hub is gone — Home is the landing destination inside the
// app shell. Keep this route as a redirect so old links/bookmarks still work.
export default function Dashboard() {
  redirect("/home");
}
