import React from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './style.css';
import './shell.css';
import './theme.js';
import App from './App.jsx';
import { ProjectsPage, currentProjectId } from './Projects.jsx';

// / = chọn project, /p/<id>/ = viewer của project đó (mọi URL API trong viewer là tương đối).
createRoot(document.getElementById('root')).render(currentProjectId() ? <App /> : <ProjectsPage />);
