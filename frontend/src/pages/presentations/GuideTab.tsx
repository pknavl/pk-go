import { Text } from "../../components/catalyst/text";
import { Panel } from "../../components/ui";

/** Tips and standards for presenters. */
export function GuideTab() {
  return (
    <div className="max-w-2xl space-y-6">
      <Panel title="The format">
        <Text>20 slides, shown for 20 seconds each.</Text>
      </Panel>
      <Panel title="Tips">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Aim for clear visuals.</li>
          <li>Test links and videos in advance.</li>
        </ul>
      </Panel>
    </div>
  );
}
