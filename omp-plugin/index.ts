import { type ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { jsx } from "@oh-my-pi/pi-tui";
import { registerLearnerPlugin } from "./learner.mjs";
import { ORIGIN_MARKER_TYPE } from "./learner/origin-journal.mjs";

export function ompLearner(pi: ExtensionAPI) {
  pi.setLabel("OMP Learner");
  pi.registerMessageRenderer("learner-status", (message) => {
    if (typeof message.content !== "string") {
      return;
    }

    return jsx("card", {
      head: "Learner Status",
      tone: "info",
      children: jsx("text", {
        text: message.content,
      }),
    });
  });

  // Keep origin markers in the advisor transcript without adding terminal rows.
  pi.registerMessageRenderer(ORIGIN_MARKER_TYPE, () => ({
    render: () => [],
  }));

  registerLearnerPlugin(pi);
}

export default ompLearner;
