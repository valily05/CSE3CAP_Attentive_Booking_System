import {screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {describe,expect,it,vi} from "vitest";
import {renderWithIntl} from "@/test/render";
import {SelectMenu} from "./SelectMenu";
const options=[{value:"all",label:"All"},{value:"north",label:"North"},{value:"south",label:"South"}];
const setup=()=>{const onChange=vi.fn();renderWithIntl(<SelectMenu label="View branch" value="all" valueLabel="All" options={options} onChange={onChange}/>);return {onChange,user:userEvent.setup(),trigger:screen.getByRole("combobox",{name:"View branch"})}};
describe("SelectMenu",()=>{
 it("marks the current branch and picks another with the mouse",async()=>{
  const {onChange,user,trigger}=setup();await user.click(trigger);
  expect(screen.getByRole("option",{name:"All"})).toHaveAttribute("aria-selected","true");
  await user.click(screen.getByRole("option",{name:"South"}));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("south");expect(screen.queryByRole("listbox")).not.toBeInTheDocument();expect(trigger).toHaveFocus();
 });
 it("works with arrow keys, typing and Enter",async()=>{
  const {onChange,user}=setup();await user.tab();await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");expect(onChange).toHaveBeenLastCalledWith("north");
  await user.keyboard("{Enter}s{Enter}");expect(onChange).toHaveBeenLastCalledWith("south");
 });
 it("closes without a change on Escape or an outside click",async()=>{
  const {onChange,user,trigger}=setup();await user.click(trigger);await user.keyboard("{Escape}");expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  await user.click(trigger);await user.click(document.body);expect(screen.queryByRole("listbox")).not.toBeInTheDocument();expect(onChange).not.toHaveBeenCalled();
 });
});
