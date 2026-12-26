import {screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {beforeAll,describe,expect,it,vi} from "vitest";
import {renderWithIntl} from "@/test/render";
import type {Psychologist} from "@/lib/types";
import {PsychologistDialog} from "./PsychologistDialog";
beforeAll(()=>{HTMLDialogElement.prototype.showModal??=function(this:HTMLDialogElement){this.open=true};HTMLDialogElement.prototype.close??=function(this:HTMLDialogElement){this.open=false}});
const catalog={locations:[{id:"north",name:"North",active:true}],services:[{id:"s1",name:"Counselling",lengthMinutes:60,ageGroup:"adult" as const,active:true}]};
const base:Psychologist={id:"p1",name:"Ayu",title:"M.Psi.",specialty:"Relationships",bio:"",photoUrl:"",sessionTypes:["video"],locationIds:["north"],serviceIds:["s1"]};
const show=(p:Psychologist,onClose=vi.fn())=>{renderWithIntl(<PsychologistDialog psychologist={p} catalog={catalog} hoursHref="/admin/hours?psych=p1" bookHref="/admin/new?psych=p1" onClose={onClose}/>);return {onClose,dialog:screen.getByRole("dialog",{name:"Ayu"})}};
describe("PsychologistDialog",()=>{
 it("shows the stored profile facts",()=>{
  const {dialog}=show({...base,bio:"Works with couples.",directoryMetadata:{experienceLabel:"15+ years",gender:"female",areasOfExperience:["anxiety"]}});
  for(const text of ["Works with couples.","Relationships","North","Counselling","Anxiety","Female"])expect(within(dialog).getByText(text)).toBeInTheDocument();
  expect(within(dialog).getByRole("link",{name:"Book a session"})).toHaveAttribute("href","/admin/new?psych=p1");
  expect(within(dialog).getByText(/15\+ years/)).toBeInTheDocument();expect(within(dialog).queryByText("Not added yet")).not.toBeInTheDocument();
 });
 it("says what is missing and closes",async()=>{
  const {dialog,onClose}=show(base);expect(within(dialog).getAllByText("Not added yet")).toHaveLength(4);
  await userEvent.click(within(dialog).getByRole("button",{name:"Close"}));expect(onClose).toHaveBeenCalledOnce();
 });
});
