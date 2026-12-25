import { setupGroups } from "../src/setup/setupCodes";
import { quickSetupSteps } from "../src/setup/SetupDialog";

test("quick setup only uses codes from the list", () => {
    const listed = setupGroups.reduce((codes, group) => codes.concat(group.codes.map(({ code }) => code)), [] as string[]);

    quickSetupSteps.forEach(({ code }) => expect(listed).toContain(code));
});
