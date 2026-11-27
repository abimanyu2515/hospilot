import { SettingsPanels } from "@/components/workspace/settings-panels";
import { PageHeader } from "@/components/ui/page-header";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Workspace connection and the demo data kept in this browser." />
      <SettingsPanels />
    </>
  );
}
