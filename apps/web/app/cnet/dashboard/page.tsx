import { MetricsCard } from "@/components/MetricsCard"
import { SonarFindingsPanel } from "@/components/SonarFindingsPanel"
import { Boxes, DashPage } from "./_components/dash-page"

export default function DashboardPage() {
  return (
    <DashPage title="Overview" note="Dashboard" flush>
      <Boxes className="md:grid-cols-3">
        <MetricsCard title="CPU usage" value={45.2} unit="%" variant="default" />
        <MetricsCard title="Memory usage" value={62.8} unit="%" variant="warning" />
        <MetricsCard title="Disk usage" value={38.5} unit="%" variant="success" />
      </Boxes>
      <SonarFindingsPanel />
    </DashPage>
  )
}
