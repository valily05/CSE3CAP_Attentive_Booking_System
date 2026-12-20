import {AdminAccounts} from "@/components/admin/AdminAccounts";
import {RequireRole} from "@/components/shell/RequireRole";
export default function Page(){return <RequireRole role="admin"><AdminAccounts/></RequireRole>}
