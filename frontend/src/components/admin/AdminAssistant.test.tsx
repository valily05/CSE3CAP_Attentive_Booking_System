import {describe,expect,it,vi} from "vitest";
import {http,HttpResponse} from "msw";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {AdminAssistant} from "./AdminAssistant";

const {navigationPush}=vi.hoisted(()=>({navigationPush:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({push:navigationPush})}));

function setup(enabled=true){server.use(
 http.get("*/api/admin/knowledge/conversations",()=>HttpResponse.json({conversations:[]})),
 http.post("*/api/admin/knowledge/conversations",()=>HttpResponse.json({id:"chat1",title:"",pinned:false,updatedAt:"2026-12-14T00:00:00Z",messages:[]},{status:201})),
 http.get("*/api/admin/knowledge/system",()=>HttpResponse.json({sources:[]})),
 http.get("*/api/admin/knowledge/status",()=>HttpResponse.json({enabled})),
 http.get("*/api/admin/knowledge/documents",()=>HttpResponse.json({documents:[]})),
)}
describe("Internal knowledge assistant",()=>{
 it("shows setup state without pretending to generate answers",async()=>{
  setup(false);renderWithIntl(<AdminAssistant/>);
  expect(await screen.findByText(/AI answers are not configured/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Your question"),"What is the policy?");
  expect(screen.getByRole("button",{name:"Send"})).toBeDisabled();
 });
 it("shows grounded answers, source evidence, follow-up context and clears the conversation",async()=>{
  setup();const requests:{question:string;previous:string[]}[]=[];
  server.use(http.post("*/api/admin/knowledge/ask",async({request})=>{
   requests.push(await request.json() as {question:string;previous:string[]});
   return HttpResponse.json({found:true,claims:[{text:"Use the fictional test process.",source:"S1",quote:"Test staff review the rehearsal."}],sources:[{id:"doc1",citation:"S1",title:"Fictional test manual",revision:1,ordinal:0,content:"Test staff review the rehearsal."}]});
  }));
  renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();
  await user.type(screen.getByLabelText("Your question"),"How does the test work?");await user.click(screen.getByRole("button",{name:"Send"}));
  expect(await screen.findByText("Use the fictional test process.")).toBeInTheDocument();
  expect(screen.getByText(/S1 · Fictional test manual/)).toBeInTheDocument();
  await user.type(screen.getByLabelText("Your question"),"What happens next?");await user.click(screen.getByRole("button",{name:"Send"}));
  await waitFor(()=>expect(requests).toHaveLength(2));expect(requests[1].previous).toEqual(["How does the test work?"]);
  await waitFor(()=>expect(screen.getByRole("button",{name:"New conversation"})).toBeEnabled());
  await user.click(screen.getByRole("button",{name:"New conversation"}));expect(screen.queryByText("How does the test work?")).not.toBeInTheDocument();
 });
 it("handles no matching knowledge and provider failures",async()=>{
  setup();let fail=false;
  server.use(http.post("*/api/admin/knowledge/ask",()=>fail?HttpResponse.json({error:"knowledge_unavailable"},{status:503}):HttpResponse.json({found:false,claims:[],sources:[]})));
  renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();
  await user.type(screen.getByLabelText("Your question"),"Unknown procedure");await user.click(screen.getByRole("button",{name:"Send"}));
  expect(await screen.findByText(/couldn’t find enough information/)).toBeInTheDocument();expect(screen.getByText(/Try a documented procedure/)).toBeInTheDocument();fail=true;
  await user.type(screen.getByLabelText("Your question"),"Retry procedure");await user.click(screen.getByRole("button",{name:"Send"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("AI provider is unavailable");
 });
 it("saves a reviewed document and confirms deletion",async()=>{
  setup(false);let saved:Record<string,unknown>|undefined;let removed=false;
  server.use(http.post("*/api/admin/knowledge/documents",async({request})=>{saved=await request.json() as Record<string,unknown>;return HttpResponse.json({...saved,id:"doc1",revision:1,updatedAt:"2026-12-12T00:00:00Z"})}),
   http.post("*/api/admin/knowledge/documents/doc1/delete",()=>{removed=true;return new HttpResponse(null,{status:204})}));
  renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();await user.click(screen.getByRole("button",{name:"Knowledge sources"}));await user.click(screen.getByRole("button",{name:"Add source"}));
  await user.type(screen.getByLabelText("Document title"),"Fictional procedure");await user.type(screen.getByLabelText("Document text"),"This is fictional test guidance.");
  await user.click(screen.getByRole("checkbox",{name:/I reviewed this source/}));await user.click(screen.getByRole("button",{name:"Save and index"}));
  expect(await screen.findByText("Source saved and search index updated.")).toBeInTheDocument();expect(saved?.approved).toBe(true);
  await user.click(screen.getByRole("button",{name:"Delete source"}));expect(removed).toBe(false);await user.click(screen.getByRole("button",{name:"Delete permanently"}));
  expect(await screen.findByText("Source and search index deleted.")).toBeInTheDocument();expect(removed).toBe(true);
 });
 it("rejects unsupported imported files",async()=>{
  setup();renderWithIntl(<AdminAssistant/>);const user=userEvent.setup({applyAccept:false});await user.click(screen.getByRole("button",{name:"Knowledge sources"}));
  await user.upload(screen.getByLabelText("Import text or Markdown"),new File(["test"],"manual.pdf",{type:"application/pdf"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a valid UTF-8");
 });
});

it("answers client scheduling questions inside the chat without a client tab",async()=>{
 setup();server.use(http.post("*/api/admin/knowledge/ask",()=>HttpResponse.json({kind:"client_selection",found:false,claims:[],sources:[],lookup:{query:"",date:"2026-12-14",clients:[]}})));
 renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();await user.type(screen.getByLabelText("Your question"),"Does this client have a session today?");await user.click(screen.getByRole("button",{name:"Send"}));
 expect(await screen.findByText(/Which client do you mean/)).toBeInTheDocument();expect(screen.queryByRole("button",{name:"Client schedules"})).not.toBeInTheDocument();expect(screen.queryByRole("button",{name:"Conversations"})).not.toBeInTheDocument();expect(screen.getByRole("complementary",{name:"Your conversations"})).toBeInTheDocument();
});

it("sends with Enter, preserves Shift+Enter and ordinary spaces",async()=>{
 setup();let calls=0;server.use(http.post("*/api/admin/knowledge/ask",()=>{calls++;return HttpResponse.json({found:false,claims:[],sources:[]})}));
 renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();const field=screen.getByLabelText("Your question");await user.type(field,"How does booking work?");expect(calls).toBe(0);
 await user.keyboard("{Shift>}{Enter}{/Shift}");expect(field).toHaveValue("How does booking work?\n");expect(calls).toBe(0);await user.keyboard("{Enter}");await waitFor(()=>expect(calls).toBe(1));
});
it("opens, pins and deletes a saved account conversation",async()=>{
 setup();let pinned=false,deleted=false;
 const chat={id:"saved1",title:"Saved procedure question",pinned:false,updatedAt:"2026-12-14T00:00:00Z"};
 server.use(http.get("*/api/admin/knowledge/conversations",()=>HttpResponse.json({conversations:deleted?[]:[{...chat,pinned}]})),http.get("*/api/admin/knowledge/conversations/saved1",()=>HttpResponse.json({...chat,messages:[{question:"Saved procedure question",answer:{found:false,claims:[],sources:[]}}]})),http.put("*/api/admin/knowledge/conversations/saved1/pin",()=>{pinned=true;return new HttpResponse(null,{status:204})}),http.post("*/api/admin/knowledge/conversations/saved1/delete",()=>{deleted=true;return new HttpResponse(null,{status:204})}));
 renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();await user.click(await screen.findByRole("button",{name:/Pin Saved procedure/}));await waitFor(()=>expect(pinned).toBe(true));await screen.findByRole("button",{name:"Unpin Saved procedure question"});expect(screen.queryByRole("checkbox",{name:/Pinned only/})).not.toBeInTheDocument();await user.click(await screen.findByRole("button",{name:/Saved procedure question.*2026/}));expect(await screen.findByText(/Saved answers are historical snapshots/)).toBeInTheDocument();
 await user.click(await screen.findByRole("button",{name:"Delete conversation Saved procedure question"}));expect(screen.queryByRole("button",{name:"Delete permanently"})).not.toBeInTheDocument();await waitFor(()=>expect(deleted).toBe(true));
});

it("keeps live client context for a date follow-up without sending it to Gemini",async()=>{
 setup();const bodies:Record<string,unknown>[]=[];
 server.use(http.post("*/api/admin/knowledge/ask",async({request})=>{bodies.push(await request.json() as Record<string,unknown>);return HttpResponse.json({kind:"client_schedule",found:false,claims:[],sources:[],lookup:{query:"Rina",date:"2026-12-14",clients:[],schedule:{client:{id:"client-one",name:"Rina Test",email:"rina@example.test"},date:"2026-12-14",timeZone:"WIB",checkedAt:"2026-12-14T00:00:00Z",confirmed:0,bookings:[]}}})}));
 renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();await user.type(screen.getByLabelText("Your question"),"Does Rina Test have a session today?");await user.keyboard("{Enter}");expect(await screen.findByText(/Rina Test has no confirmed sessions/)).toBeInTheDocument();await user.type(screen.getByLabelText("Your question"),"What about tomorrow?");await user.keyboard("{Enter}");await waitFor(()=>expect(bodies).toHaveLength(2));expect(bodies[1].clientId).toBe("client-one");expect(bodies[1].previous).toEqual([]);
});

it("accepts a missing client's name as a normal chat reply",async()=>{
 setup(false);const bodies:Record<string,unknown>[]=[];server.use(http.post("*/api/admin/knowledge/ask",async({request})=>{bodies.push(await request.json() as Record<string,unknown>);return HttpResponse.json({kind:"client_selection",found:false,claims:[],sources:[],lookup:{query:"",date:"2026-12-14",clients:[]}})}));
 renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();await user.type(screen.getByLabelText("Your question"),"Does this client have a session today?");await user.keyboard("{Enter}");expect(await screen.findByText(/Which client do you mean/)).toBeInTheDocument();await user.type(screen.getByLabelText("Your question"),"Rina Test");await user.keyboard("{Enter}");await waitFor(()=>expect(bodies).toHaveLength(2));expect(bodies[1].lookupQuery).toBe("Rina Test");expect(bodies[1].lookupDate).toBe("2026-12-14");
});

it("keeps branch context for a date follow-up and excludes live data from model history",async()=>{
 setup();const bodies:Record<string,unknown>[]=[];
 server.use(http.post("*/api/admin/knowledge/ask",async({request})=>{const body=await request.json() as Record<string,unknown>;bodies.push(body);return HttpResponse.json({kind:"client_operations",operation:{operation:"branch_schedule",branch:"bsd",date:bodies.length===1?"2026-12-14":"2026-12-15",records:[],more:false,offset:0},found:false,claims:[],sources:[]})}));
 renderWithIntl(<AdminAssistant/>);const user=userEvent.setup();const input=await screen.findByRole("textbox",{name:"Your question"});await user.type(input,"Show BSD sessions today{Enter}");await screen.findByText(/Daily sessions.*BSD/);await user.type(input,"What about tomorrow?{Enter}");await waitFor(()=>expect(bodies).toHaveLength(2));expect(bodies[1]).toMatchObject({operation:"branch_schedule",branch:"bsd",lookupDate:"",previous:[]});
});

it("provides client navigation instructions without opening or minimizing anything",async()=>{
 setup(false);let asks=0;const hide=vi.fn();navigationPush.mockClear();server.use(http.post("*/api/admin/knowledge/ask",()=>{asks++;return HttpResponse.json({found:false,claims:[],sources:[]})}));
 renderWithIntl(<AdminAssistant onNavigate={hide}/>);const user=userEvent.setup();await user.type(await screen.findByRole("textbox",{name:"Your question"}),"how to view all client list ?{Enter}");expect(await screen.findByText("Open Clients from the admin navigation.")).toBeInTheDocument();expect(navigationPush).not.toHaveBeenCalled();expect(hide).not.toHaveBeenCalled();expect(asks).toBe(0);
});

it("routes the exact Jakarta psychologist-list question to the filtered directory",async()=>{
 setup(false);navigationPush.mockClear();const hide=vi.fn();renderWithIntl(<AdminAssistant onNavigate={hide}/>);const user=userEvent.setup();await user.type(await screen.findByRole("textbox",{name:"Your question"}),"give me list of psychologist at jakarta branch{Enter}");expect(await screen.findByText("Set the branch filter in the top bar to Jakarta.")).toBeInTheDocument();expect(navigationPush).not.toHaveBeenCalled();expect(hide).not.toHaveBeenCalled();
});
