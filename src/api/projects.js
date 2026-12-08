/**
 * Project, adaptation and EDL routes. Contract: docs/app-spec/API.md § Projects.
 * The logic lives in ./projects/; handlers only translate HTTP.
 * @module api/projects
 */

import { Router } from 'express';
import { errorHandler } from './lib/httpErrors.js';
import {
  addAdaptation,
  patchAdaptation,
  publicAdaptation,
  removeAdaptation,
} from './projects/adaptations.js';
import { createProject } from './projects/create.js';
import { readEdl, replaceEdl } from './projects/edl.js';
import {
  listProjects,
  publicProject,
  requireProject,
  saveProject,
  unregisterProject,
  updateProject,
} from './projects/store.js';
import { compositionRoutes } from './projects/compositionRoutes.js';

export const projectsRouter = Router();

projectsRouter.get('/projects', (_req, res) => {
  const data = listProjects();
  res.json({ data, total: data.length });
});

projectsRouter.post('/projects', (req, res) => {
  res.status(201).json(createProject(req.body));
});

projectsRouter.get('/projects/:id', (req, res) => {
  const { project, dir } = requireProject(req.params.id);
  res.json(publicProject(project, dir, req.params.id));
});

projectsRouter.put('/projects/:id', (req, res) => {
  res.json(updateProject(req.params.id, req.body));
});

projectsRouter.delete('/projects/:id', (req, res) => {
  unregisterProject(req.params.id);
  res.status(204).end();
});

projectsRouter.post('/projects/:id/adaptations', (req, res) => {
  const { project } = requireProject(req.params.id);
  const adaptation = addAdaptation(project, req.body);
  saveProject(req.params.id, project);
  res.status(201).json(publicAdaptation(adaptation, req.params.id));
});

projectsRouter.put('/projects/:id/adaptations/:aid', (req, res) => {
  const { project } = requireProject(req.params.id);
  const adaptation = patchAdaptation(project, req.params.aid, req.body);
  saveProject(req.params.id, project);
  res.json(publicAdaptation(adaptation, req.params.id));
});

projectsRouter.delete('/projects/:id/adaptations/:aid', (req, res) => {
  const { project } = requireProject(req.params.id);
  removeAdaptation(project, req.params.aid);
  saveProject(req.params.id, project);
  res.status(204).end();
});

projectsRouter.get('/projects/:id/edl/:aid', (req, res) => {
  res.json(readEdl(req.params.id, req.params.aid));
});

projectsRouter.put('/projects/:id/edl/:aid', (req, res) => {
  res.json(replaceEdl(req.params.id, req.params.aid, req.body));
});

projectsRouter.use('/projects/:id/compositions', compositionRoutes);

projectsRouter.use(errorHandler);
