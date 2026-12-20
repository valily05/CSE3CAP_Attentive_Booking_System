import {it,expect,vi,beforeAll,afterAll} from "vitest";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {PasswordRecovery} from "./PasswordRecovery";
const {replace}=vi.hoisted(()=>({replace:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({replace})}));
beforeAll(()=>{vi.stubGlobal("matchMedia",()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}}))});
afterAll(()=>vi.unstubAllGlobals());
it("accepts an administrator invitation through its own endpoint with matching passwords",async()=>{
 let payload:unknown;server.use(http.post("*/api/auth/admin-activation",async({request})=>{payload=await request.json();return HttpResponse.json({email:"fictional-admin@example.test"})}));
 const token="a".repeat(43);renderWithIntl(<PasswordRecovery token={token} adminInvitation/>);const user=userEvent.setup();
 expect(screen.getByRole("heading",{name:"Activate your admin account"})).toBeInTheDocument();const save=screen.getByRole("button",{name:"Save password"});expect(save).toBeDisabled();
 await user.type(screen.getByLabelText("New password"),"NewAdminPass123!");expect(save).toBeDisabled();await user.type(screen.getByLabelText(/Confirm new password/),"NewAdminPass123!");await user.click(save);
 await waitFor(()=>expect(payload).toEqual({token,password:"NewAdminPass123!"}));await waitFor(()=>expect(replace).toHaveBeenCalledWith("/signin"));
});
