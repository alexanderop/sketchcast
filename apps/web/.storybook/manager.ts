import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

addons.setConfig({
  theme: create({
    base: "dark",
    brandTitle: "Sketchcast UI",
    brandUrl: "?path=/story/overview-sketchcast-ui--gallery",
    brandTarget: "_self",
    colorPrimary: "#ff6bed",
    colorSecondary: "#bd238d",
    appBg: "#10141a",
    appContentBg: "#13171d",
    appBorderColor: "#2a303a",
    barBg: "#181d25",
    barSelectedColor: "#ff8cf1",
  }),
});
