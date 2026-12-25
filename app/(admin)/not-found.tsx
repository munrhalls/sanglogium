import { ClosedDoor } from "@/features/admin";
import { getDoorFault } from "@/features/admin/server";

export default async function NotFound() {
  return <ClosedDoor fault={(await getDoorFault()) ?? "stranger"} />;
}
