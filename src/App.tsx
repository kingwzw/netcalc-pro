import { ExportStudioModal } from '@/components/ExportStudioModal';
import { Layout } from '@/components/Layout';
import { AppProvider, useApp } from '@/context/AppContext';
import { BatchExportPage } from '@/pages/BatchExportPage';
import { FixedSubnetPage } from '@/pages/FixedSubnetPage';
import { GovernancePage } from '@/pages/GovernancePage';
import { InspectorPage } from '@/pages/InspectorPage';
import { Ipv6ToolkitPage } from '@/pages/Ipv6ToolkitPage';
import { SubnetTreePage } from '@/pages/SubnetTreePage';
import { VlsmPage } from '@/pages/VlsmPage';

function WorkspaceRouter() {
  const { activeTab } = useApp();

  switch (activeTab) {
    case 'inspector':
      return <InspectorPage />;
    case 'fixed':
      return <FixedSubnetPage />;
    case 'vlsm':
      return <VlsmPage />;
    case 'tree':
      return <SubnetTreePage />;
    case 'governance':
      return <GovernancePage />;
    case 'batch':
      return <BatchExportPage />;
    case 'ipv6':
      return <Ipv6ToolkitPage />;
  }
}

export function App() {
  return (
    <AppProvider>
      <Layout>
        <WorkspaceRouter />
      </Layout>
      <ExportStudioModal />
    </AppProvider>
  );
}

export default App;
