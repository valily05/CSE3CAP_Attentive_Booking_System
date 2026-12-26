import {screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {beforeAll,describe,expect,it} from "vitest";
import {renderWithIntl} from "@/test/render";
import {server} from "@/test/server";
import type {AuditEntry} from "./AuditDialog";
import {History} from "./History";
beforeAll(()=>{HTMLDialogElement.prototype.showModal??=function(this:HTMLDialogElement){this.open=true};HTMLDialogElement.prototype.close??=function(this:HTMLDialogElement){this.open=false}});
const at="2026-03-02T03:00:00Z",actor="admin@attentive.test";
async function open(entry:Omit<AuditEntry,"at"|"actor">){
 server.use(http.get("*/api/admin/history",()=>HttpResponse.json({entries:[{at,actor,...entry}]})),http.get("*/api/catalog",()=>HttpResponse.json({locations:[{id:"north",name:"North",active:true}],services:[]})),http.get("*/api/psychologists",()=>HttpResponse.json({psychologists:[]})));
 renderWithIntl(<History/>);await userEvent.click(await screen.findByRole("button",{name:/^View changes:/}));return within(await screen.findByRole("dialog"));
}
describe("audit entry details",()=>{
 it("shows the client and the values before and after",async()=>{
  const dialog=await open({action:"client:update",detail:{clientName:"Rina",changes:[{field:"phone",from:"0811",to:"0822"}]}});
  expect(dialog.getByRole("heading",{name:"updated client details"})).toBeInTheDocument();
  for(const text of ["Rina","Phone","0811","0822"])expect(dialog.getByText(text)).toBeInTheDocument();
 });
 it("is honest about older entries and saves without changes",async()=>{
  const dialog=await open({action:"client:update",detail:{clientName:"Rina"}});expect(dialog.getByText(/weren’t recorded/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole("button",{name:"Close"}));expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
 });
 it("explains a status change and its reason",async()=>{
  const dialog=await open({action:"status:confirmed→cancelled",code:"ATT-1",detail:{cancelReason:"travel",bookingStart:at}});
  for(const text of ["Confirmed","Cancelled","ATT-1","I'm travelling"])expect(dialog.getByText(text)).toBeInTheDocument();
 });
 it("spells out working hours and settings",async()=>{
  const dialog=await open({action:"psychologist:hours",detail:{psychologistName:"Ayu",changes:[{field:"hours",from:[],to:[{weekday:1,start:540,end:720,mode:"in_person",locationId:"north"}]},{field:"break_minutes",from:15,to:20}]}});
  for(const text of ["No working hours","Monday","09:00–12:00","Break between sessions (minutes)","20"])expect(dialog.getByText(text)).toBeInTheDocument();expect(await dialog.findByText("North")).toBeInTheDocument();
 });
});
