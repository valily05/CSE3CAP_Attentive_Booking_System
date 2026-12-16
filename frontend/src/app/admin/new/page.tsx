import { NewBookingForm } from "@/components/admin/NewBookingForm";
import { RequireRole } from "@/components/shell/RequireRole";

export default async function Page() {
  return <RequireRole role="admin"><NewBookingForm /></RequireRole>;
}
