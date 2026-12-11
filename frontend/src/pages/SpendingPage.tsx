import { useAppData } from "../components/Layout";
import SpendingView from "../components/SpendingView";

export default function SpendingPage() {
  const { groups, version } = useAppData();
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Spending</h1>
          <span className="sub">Your share of what you spent with others. Payments between people aren't counted.</span>
        </div>
      </div>
      <SpendingView groups={groups} version={version} />
    </div>
  );
}
