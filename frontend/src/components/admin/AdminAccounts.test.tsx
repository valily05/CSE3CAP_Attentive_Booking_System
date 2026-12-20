import {describe,it,expect,vi,beforeEach,beforeAll,afterAll} from "vitest";
import {screen,waitFor,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {AdminAccounts} from "./AdminAccounts";
const access=vi.hoisted(()=>({superAdmin:true}));
const toast=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/toast",()=>({showToast:toast}));
const dialogMethods={showModal:Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,"showModal"),close:Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,"close")};
beforeAll(()=>{Object.defineProperty(HTMLDialogElement.prototype,"showModal",{configurable:true,value:function(this:HTMLDialogElement){this.setAttribute("open","")}});Object.defineProperty(HTMLDialogElement.prototype,"close",{configurable:true,value:function(this:HTMLDialogElement){this.removeAttribute("open")}})});
afterAll(()=>{for(const name of ["showModal","close"] as const){const descriptor=dialogMethods[name];if(descriptor)Object.defineProperty(HTMLDialogElement.prototype,name,descriptor);else Reflect.deleteProperty(HTMLDialogElement.prototype,name)}});
vi.mock("@/components/shell/Session",()=>({useSession:()=>({me:{role:"admin",superAdmin:access.superAdmin}})}));
beforeEach(()=>{access.superAdmin=true;toast.mockClear()});
describe("Admin account management",()=>{
 it("does not offer management to regular admins",()=>{access.superAdmin=false;renderWithIntl(<AdminAccounts/>);expect(screen.getByRole("alert")).toBeInTheDocument();expect(screen.queryByRole("button",{name:"Send invitation"})).not.toBeInTheDocument()});
 it("requires the owner's password and never accepts a role or shared password for the invitee",async()=>{
  let payload:unknown;server.use(http.get("*/api/admin/accounts",()=>HttpResponse.json({accounts:[]})),http.post("*/api/admin/accounts/invite",async({request})=>{payload=await request.json();return new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminAccounts/>);const user=userEvent.setup(),send=screen.getByRole("button",{name:"Send invitation"});expect(send).toBeDisabled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();await user.type(screen.getByLabelText("Admin email address"),"fictional-admin@example.test");expect(send).toBeEnabled();await user.click(send);
  expect(screen.getByRole("dialog",{name:"Confirm invitation"})).toBeInTheDocument();expect(payload).toBeUndefined();const confirm=screen.getByRole("button",{name:"Confirm & send"});expect(confirm).toBeDisabled();await user.type(screen.getByLabelText("Your Super Admin password"),"fictional owner password");await user.click(confirm);
  await waitFor(()=>expect(payload).toEqual({email:"fictional-admin@example.test",currentPassword:"fictional owner password",locale:"en"}));await waitFor(()=>expect(screen.queryByRole("dialog")).not.toBeInTheDocument());expect(toast).toHaveBeenCalledWith("Invitation sent. The admin can use the email link to set their password.",false);
 });
 it("keeps the popup open on an incorrect password and only sends after a successful retry",async()=>{
  let attempts=0;server.use(http.get("*/api/admin/accounts",()=>HttpResponse.json({accounts:[]})),http.post("*/api/admin/accounts/invite",()=>{attempts++;return attempts===1?HttpResponse.json({error:"bad_credentials"},{status:401}):new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminAccounts/>);const user=userEvent.setup();await user.type(screen.getByLabelText("Admin email address"),"invite@example.test");await user.click(screen.getByRole("button",{name:"Send invitation"}));await user.type(screen.getByLabelText("Your Super Admin password"),"wrong password");await user.click(screen.getByRole("button",{name:"Confirm & send"}));expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect password");expect(screen.getByRole("dialog")).toBeInTheDocument();expect(toast).not.toHaveBeenCalled();expect(screen.getByLabelText("Your Super Admin password")).toHaveValue("");await user.type(screen.getByLabelText("Your Super Admin password"),"correct password");await user.click(screen.getByRole("button",{name:"Confirm & send"}));await waitFor(()=>expect(toast).toHaveBeenCalledTimes(1));expect(attempts).toBe(2);
 });
 it("cancels confirmation without sending an invitation",async()=>{
  let sent=false;server.use(http.get("*/api/admin/accounts",()=>HttpResponse.json({accounts:[]})),http.post("*/api/admin/accounts/invite",()=>{sent=true;return new HttpResponse(null,{status:204})}));renderWithIntl(<AdminAccounts/>);const user=userEvent.setup();await user.type(screen.getByLabelText("Admin email address"),"invite@example.test");await user.click(screen.getByRole("button",{name:"Send invitation"}));await user.click(screen.getAllByRole("button",{name:"Cancel"}).at(-1)!);expect(screen.queryByRole("dialog")).not.toBeInTheDocument();expect(sent).toBe(false);
 });
 it("protects Super Admin rows and confirms disabling an admin",async()=>{
  let disabled=false;server.use(http.get("*/api/admin/accounts",()=>HttpResponse.json({accounts:[{id:"owner",email:"owner@example.test",superAdmin:true,status:"active",createdAt:"2026-12-19T00:00:00Z"},{id:"regular",email:"regular@example.test",superAdmin:false,status:disabled?"disabled":"active",createdAt:"2026-12-19T00:00:00Z"}]})),http.post("*/api/admin/accounts/regular/access",async({request})=>{expect(await request.json()).toEqual({currentPassword:"owner password",disabled:true});disabled=true;return new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminAccounts/>);const user=userEvent.setup();const buttons=await screen.findAllByRole("button",{name:"Disable account"});expect(buttons).toHaveLength(1);await user.click(buttons[0]);expect(disabled).toBe(false);
  const popup=screen.getByRole("dialog",{name:"Disable account"});expect(within(popup).getByText("regular@example.test")).toBeInTheDocument();const password=within(popup).getByLabelText("Your Super Admin password");await user.type(password,"owner password");await user.click(within(popup).getByRole("button",{name:"Disable account"}));await waitFor(()=>expect(disabled).toBe(true));expect(await screen.findByRole("button",{name:"Enable account"})).toBeInTheDocument();
 });
});
