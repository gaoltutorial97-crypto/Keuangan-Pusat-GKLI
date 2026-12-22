import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import StaffDistribusi from './StaffDistribusi.tsx';
import PublicStatistikForm from './PublicStatistikForm.tsx';
import './index.css';

const urlParams = new URLSearchParams(window.location.search);
const isStaffDistribusi = urlParams.get('staff') === 'distribusi';
const isFormStatistik = urlParams.get('form') === 'statistik';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isStaffDistribusi ? <StaffDistribusi /> : isFormStatistik ? <PublicStatistikForm /> : <App />}
  </StrictMode>,
);
