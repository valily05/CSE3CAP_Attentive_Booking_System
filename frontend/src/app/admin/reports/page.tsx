import {Reports} from "@/components/admin/Reports";
import {RequireRole} from "@/components/shell/RequireRole";
export default function Page(){return <RequireRole role="admin"><Reports/></RequireRole>}
