import {describe,expect,it} from "vitest";
import {fitEmail} from "./EmailPreviewFrame";
const email={width:592,height:850};
describe("fitEmail",()=>{
 it("shrinks the whole email to the free height",()=>expect(fitEmail(email,{width:700,height:680})).toBeCloseTo(.8));
 it("never enlarges a short email",()=>expect(fitEmail({width:592,height:300},{width:900,height:900})).toBe(1));
 it("stays readable when the message is very long",()=>expect(fitEmail({width:592,height:4000},{width:700,height:680})).toBe(.6));
 it("always fits the width on phones",()=>expect(fitEmail(email,{width:296,height:Infinity})).toBe(.5));
});
