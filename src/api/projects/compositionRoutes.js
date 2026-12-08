/**
 * Composition routes — mounted on `/api/projects/:id/compositions` by the
 * main projects router.
 * @module api/projects/compositionRoutes
 */

import { Router } from 'express';
import {
  addComposition,
  patchComposition,
  readCompositionEdl,
  removeComposition,
  replaceCompositionEdl,
} from './compositions.js';
import { rebuildBeatSwap } from './rebuildBeatSwap.js';
import { requireProject, saveProject } from './store.js';

export const compositionRoutes = Router({ mergeParams: true });

compositionRoutes.get('/', (req, res) => {
  const { project } = requireProject(req.params.id);
  res.json({ data: project.compositions || [] });
});

compositionRoutes.post('/', (req, res) => {
  const { project, dir } = requireProject(req.params.id);
  const composition = addComposition(project, dir, req.body);
  saveProject(req.params.id, project);
  res.status(201).json(composition);
});

compositionRoutes.put('/:cid', (req, res) => {
  const { project } = requireProject(req.params.id);
  const composition = patchComposition(project, req.params.cid, req.body);
  saveProject(req.params.id, project);
  res.json(composition);
});

compositionRoutes.delete('/:cid', (req, res) => {
  const { project } = requireProject(req.params.id);
  removeComposition(project, req.params.cid);
  saveProject(req.params.id, project);
  res.status(204).end();
});

compositionRoutes.get('/:cid/edl', (req, res) => {
  const { project } = requireProject(req.params.id);
  res.json(readCompositionEdl(project, req.params.cid));
});

compositionRoutes.put('/:cid/edl', (req, res) => {
  const { project } = requireProject(req.params.id);
  const result = replaceCompositionEdl(project, req.params.cid, req.body);
  saveProject(req.params.id, project);
  res.json(result);
});

compositionRoutes.post('/:cid/rebuild', (req, res) => {
  const { project } = requireProject(req.params.id);
  const result = rebuildBeatSwap(project, req.params.cid);
  saveProject(req.params.id, project);
  res.json(result);
});
