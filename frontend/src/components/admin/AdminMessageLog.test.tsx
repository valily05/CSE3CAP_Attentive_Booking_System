import {describe,it,expect} from "vitest";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {AdminMessageLog} from "./AdminMessageLog";

describe("Scheduled email activity",()=>{
 it("filters status and requires confirmation before retrying",async()=>{
  let retried=false;
  server.use(http.get("*/api/admin/messages",()=>HttpResponse.json({messages:[
   {id:"failed1",clientName:"Fictional Client",code:"ATT-TEST",kind:"reminder_first",sentAt:"2026-12-18T01:00:00Z",status:retried?"sent":"failed",attempts:retried?2:1,canRetry:!retried},
   {id:"pending1",clientName:"Pending Client",code:"",kind:"follow_up",sentAt:"2026-12-18T01:00:00Z",status:"pending",attempts:1,canRetry:false},
  ]})),http.post("*/api/admin/messages/failed1/retry",async({request})=>{expect(await request.json()).toEqual({confirm:true});retried=true;return new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminMessageLog/>);const user=userEvent.setup();
  await user.click(screen.getByText("Email delivery history"));
  expect(await screen.findByText("Fictional Client")).toBeInTheDocument();
  expect(screen.getByText("Review before retrying")).toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox",{name:"Status"}),"failed");
  expect(screen.queryByText("Pending Client")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button",{name:"Retry email"}));expect(retried).toBe(false);
  await user.click(screen.getByRole("button",{name:"Confirm retry"}));
  await waitFor(()=>expect(retried).toBe(true));
  expect(await screen.findByText("No matching email activity")).toBeInTheDocument();
 });
});
