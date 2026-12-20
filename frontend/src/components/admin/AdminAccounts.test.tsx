import {describe,it,expect,vi,beforeEach} from "vitest";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {AdminAccounts} from "./AdminAccounts";
const access=vi.hoisted(()=>({superAdmin:true}));
vi.mock("@/components/shell/Session",()=>({useSession:()=>({me:{role:"admin",superAdmin:access.superAdmin}})}));
beforeEach(()=>{access.superAdmin=true});
describe("Admin account management",()=>{
 it("does not offer management to regular admins",()=>{access.superAdmin=false;renderWithIntl(<AdminAccounts/>);expect(screen.getByRole("alert")).toBeInTheDocument();expect(screen.queryByRole("button",{name:"Send invitation"})).not.toBeInTheDocument()});
 it("requires the owner's password and never accepts a role or shared password for the invitee",async()=>{
  let payload:unknown;server.use(http.get("*/api/admin/accounts",()=>HttpResponse.json({accounts:[]})),http.post("*/api/admin/accounts/invite",async({request})=>{payload=await request.json();return new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminAccounts/>);const user=userEvent.setup(),send=screen.getByRole("button",{name:"Send invitation"});expect(send).toBeDisabled();
  await user.type(screen.getByLabelText("Admin email address"),"fictional-admin@example.test");expect(send).toBeDisabled();await user.type(screen.getByLabelText("Your password"),"fictional owner password");await user.click(send);
  await waitFor(()=>expect(payload).toEqual({email:"fictional-admin@example.test",currentPassword:"fictional owner password",locale:"en"}));await waitFor(()=>expect(screen.getByLabelText("Your password")).toHaveValue(""));
 });
 it("protects Super Admin rows and confirms disabling an admin",async()=>{
  let disabled=false;server.use(http.get("*/api/admin/accounts",()=>HttpResponse.json({accounts:[{id:"owner",email:"owner@example.test",superAdmin:true,status:"active",createdAt:"2026-12-19T00:00:00Z"},{id:"regular",email:"regular@example.test",superAdmin:false,status:disabled?"disabled":"active",createdAt:"2026-12-19T00:00:00Z"}]})),http.post("*/api/admin/accounts/regular/access",async({request})=>{expect(await request.json()).toEqual({currentPassword:"owner password",disabled:true});disabled=true;return new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminAccounts/>);const user=userEvent.setup();const buttons=await screen.findAllByRole("button",{name:"Disable account"});expect(buttons).toHaveLength(1);await user.click(buttons[0]);expect(disabled).toBe(false);
  const password=screen.getAllByLabelText("Your password").at(-1)!;await user.type(password,"owner password");await user.click(screen.getByRole("button",{name:"Confirm change"}));await waitFor(()=>expect(disabled).toBe(true));expect(await screen.findByRole("button",{name:"Enable account"})).toBeInTheDocument();
 });
});
