import { redirect } from "next/navigation";

// The board moved to /browse (a primary destination in the app shell).
export default function BoardPage() {
  redirect("/browse");
}
