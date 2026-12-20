import {afterEach,expect,it} from "vitest";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {UrgentRecovery} from "./UrgentRecovery";
afterEach(()=>{window.location.hash=""});
it("requires matching passwords before activating a client account",async()=>{
 window.location.hash="fictional-client-token";let payload:unknown;
 server.use(http.post("*/api/client-access/details",()=>HttpResponse.json({purpose:"activate"})),http.post("*/api/client-access/redeem",async({request})=>{payload=await request.json();return new HttpResponse(null,{status:204})}));
 renderWithIntl(<UrgentRecovery/>);const user=userEvent.setup(),password=await screen.findByLabelText("New password");const button=screen.getByRole("button",{name:"Activate account"});expect(button).toBeDisabled();await user.type(password,"FictionalPassword123!");await user.type(screen.getByLabelText("Confirm new password"),"different");expect(button).toBeDisabled();expect(payload).toBeUndefined();await user.clear(screen.getByLabelText("Confirm new password"));await user.type(screen.getByLabelText("Confirm new password"),"FictionalPassword123!");await user.click(button);await waitFor(()=>expect(payload).toEqual({token:"fictional-client-token",password:"FictionalPassword123!"}));expect(await screen.findByRole("heading",{name:"Your account is ready"})).toBeInTheDocument();expect(screen.getByRole("link",{name:/Continue to login/})).toHaveAttribute("href","/signin");
});
it("confirms an email update without asking for or replacing a password",async()=>{
 window.location.hash="fictional-email-token";let payload:unknown;
 server.use(http.post("*/api/client-access/details",()=>HttpResponse.json({purpose:"email_change"})),http.post("*/api/client-access/redeem",async({request})=>{payload=await request.json();return new HttpResponse(null,{status:204})}));renderWithIntl(<UrgentRecovery/>);const user=userEvent.setup();expect(await screen.findByRole("heading",{name:"Confirm your email"})).toBeInTheDocument();expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();await user.click(screen.getByRole("button",{name:"Verify and continue"}));await waitFor(()=>expect(payload).toEqual({token:"fictional-email-token",password:""}));
});