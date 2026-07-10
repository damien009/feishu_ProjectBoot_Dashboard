import { Route, Routes } from 'react-router-dom';

import Layout from './components/Layout';
import NotFound from './pages/NotFound/NotFound';
import ConsolePage from './pages/ConsolePage/ConsolePage';
import ContactsPage from './pages/ContactsPage/ContactsPage';
import LogsPage from './pages/LogsPage/LogsPage';

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ConsolePage />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="execution-logs" element={<LogsPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;
