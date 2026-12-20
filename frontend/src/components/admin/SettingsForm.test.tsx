import {describe,it,expect,vi,beforeEach} from "vitest";
import {screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {http,HttpResponse} from "msw";
import {server} from "@/test/server";
import {renderWithIntl} from "@/test/render";
import {SettingsForm} from "./SettingsForm";
const access=vi.hoisted(()=>({superAdmin:true}));
vi.mock("@/components/shell/Session",()=>({useSession:()=>({me:{role:"admin",superAdmin:access.superAdmin}})}));
beforeEach(()=>{access.superAdmin=true});
const initial={urgentWaitWarningMinutes:30,minLeadMinutes:1440,changeCutoffMinute:480,breakMinutes:15,reminderFirstMinutes:1440,reminderSecondMinutes:120,followUpDays:60,followUpCooldownDays:30};
describe("Settings dirty state",()=>{
 it("disables unchanged/reverted values and establishes a new baseline only after saving",async()=>{
  let saves=0;server.use(http.get("*/api/admin/settings",()=>HttpResponse.json(initial)),http.put("*/api/admin/settings",()=>{saves++;return new HttpResponse(null,{status:204})}));
  renderWithIntl(<SettingsForm/>);const user=userEvent.setup();
  const input=await screen.findByRole("spinbutton",{name:"Break between sessions"}),save=screen.getByRole("button",{name:"Save settings"});
  expect(save).toBeDisabled();await user.clear(input);await user.type(input,"20");expect(save).toBeEnabled();
  await user.clear(input);await user.type(input,"15");expect(save).toBeDisabled();expect(saves).toBe(0);
  await user.clear(input);await user.type(input,"20");await user.click(save);await waitFor(()=>expect(save).toBeDisabled());expect(saves).toBe(1);
  await user.clear(input);await user.type(input,"25");await user.click(screen.getByRole("button",{name:"Discard changes"}));expect(input).toHaveValue(20);expect(save).toBeDisabled();
 });
 it("keeps edits available after a failed save",async()=>{
  server.use(http.get("*/api/admin/settings",()=>HttpResponse.json(initial)),http.put("*/api/admin/settings",()=>HttpResponse.json({error:"internal"},{status:500})));
  renderWithIntl(<SettingsForm/>);const user=userEvent.setup();const input=await screen.findByRole("spinbutton",{name:"Break between sessions"});
  await user.clear(input);await user.type(input,"20");await user.click(screen.getByRole("button",{name:"Save settings"}));await screen.findByRole("alert");
  expect(input).toHaveValue(20);expect(screen.getByRole("button",{name:"Save settings"})).toBeEnabled();expect(screen.getByText("You have unsaved changes")).toBeInTheDocument();
 });
});

it("shows regular admins read-only settings without save controls",async()=>{access.superAdmin=false;server.use(http.get("*/api/admin/settings",()=>HttpResponse.json(initial)));renderWithIntl(<SettingsForm/>);expect(await screen.findByRole("spinbutton",{name:"Break between sessions"})).toBeDisabled();expect(screen.queryByRole("button",{name:"Save settings"})).not.toBeInTheDocument();expect(screen.queryByText("All changes saved")).not.toBeInTheDocument();expect(screen.getByText("Only Super Admins can change these settings.")).toBeInTheDocument()});
