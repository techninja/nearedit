/**
 * API calls for compositions — the reusable mini-timelines that live inside
 * a project. Thin wrappers so components never build URLs.
 * Contract: docs/app-spec/API.md § Compositions.
 * @module utils/projects/compositionsApi
 */

import { api } from '#utils/api/http.js';

/**
 * @typedef {Object} Composition
 * @property {string} id
 * @property {string} name
 * @property {string} path - Absolute path to the EDL file on the server
 * @property {string} resolution - "WxH"
 * @property {number} fps
 * @property {string} createdAt
 * @property {string} updatedAt
 */

const enc = encodeURIComponent;
const base = (projectId) => `/projects/${enc(projectId)}/compositions`;

/** @param {string} projectId @returns {Promise<Composition[]>} */
export const listCompositions = async (projectId) => (await api(base(projectId))).data;

/**
 * @param {string} projectId
 * @param {{ name: string, resolution?: string, fps?: number }} body
 * @returns {Promise<Composition>}
 */
export const createComposition = (projectId, body) => api(base(projectId), { body });

/**
 * @param {string} projectId
 * @param {string} compositionId
 * @param {{ name?: string, resolution?: string, fps?: number }} body
 * @returns {Promise<Composition>}
 */
export const updateComposition = (projectId, compositionId, body) =>
  api(`${base(projectId)}/${enc(compositionId)}`, { method: 'PUT', body });

/**
 * @param {string} projectId
 * @param {string} compositionId
 * @returns {Promise<null>}
 */
export const deleteComposition = (projectId, compositionId) =>
  api(`${base(projectId)}/${enc(compositionId)}`, { method: 'DELETE' });
