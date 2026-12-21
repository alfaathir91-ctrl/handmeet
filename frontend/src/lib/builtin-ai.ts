// Types for Built-in AI (Summary Models) integration
export interface BuiltInModelInfo {
  name: string;
  display_name: string;
  status: BuiltInModelStatus;
  path: string;
  size_mb: number;
  context_size: number;
  description: string;
  gguf_file: string;
}

export type BuiltInModelStatus =
  | { type: 'not_downloaded' }
  | { type: 'downloading', progress: number }
  | { type: 'available' }
  | { type: 'corrupted', file_size: number, expected_min_size: number }
  | { type: 'error', Error: string };

// Helper functions for status handling
export function isModelAvailable(status: BuiltInModelStatus): boolean {
  return status.type === 'available';
}

export function isModelDownloading(status: BuiltInModelStatus): boolean {
  return status.type === 'downloading';
}

export function isModelNotDownloaded(status: BuiltInModelStatus): boolean {
  return status.type === 'not_downloaded';
}

export function isModelCorrupted(status: BuiltInModelStatus): boolean {
  return status.type === 'corrupted';
}

export function isModelError(status: BuiltInModelStatus): boolean {
  return status.type === 'error';
}

export function getStatusColor(status: BuiltInModelStatus): string {
  switch (status.type) {
    case 'available': return 'green';
    case 'downloading': return 'blue';
    case 'not_downloaded': return 'gray';
    case 'corrupted': return 'red';
    case 'error': return 'red';
    default: return 'gray';
  }
}

export function getStatusLabel(status: BuiltInModelStatus): string {
  switch (status.type) {
    case 'available': return 'Available';
    case 'downloading': return `Downloading ${status.progress}%`;
    case 'not_downloaded': return 'Not Downloaded';
    case 'corrupted': return 'Corrupted';
    case 'error': return 'Error';
    default: return 'Unknown';
  }
}

// Platform command wrappers for Built-in AI backend
import { getPlatform } from '@/platform';

export class BuiltInAIAPI {
  static async listModels(): Promise<BuiltInModelInfo[]> {
    const { models } = await getPlatform();
    return await models.builtinAi.listModels();
  }

  static async getModelInfo(modelName: string): Promise<BuiltInModelInfo | null> {
    const { models } = await getPlatform();
    return await models.builtinAi.getModelInfo(modelName);
  }

  static async isModelReady(modelName: string, refresh: boolean = false): Promise<boolean> {
    const { models } = await getPlatform();
    return await models.builtinAi.isModelReady(modelName, refresh);
  }

  static async getAvailableModel(): Promise<string | null> {
    const { models } = await getPlatform();
    return await models.builtinAi.getAvailableModel();
  }

  static async downloadModel(modelName: string): Promise<void> {
    const { models } = await getPlatform();
    await models.builtinAi.downloadModel(modelName);
  }

  static async cancelDownload(modelName: string): Promise<void> {
    const { models } = await getPlatform();
    await models.builtinAi.cancelDownload(modelName);
  }

  static async deleteModel(modelName: string): Promise<void> {
    const { models } = await getPlatform();
    await models.builtinAi.deleteModel(modelName);
  }

  static async getModelsDirectory(): Promise<string> {
    const { models } = await getPlatform();
    return await models.builtinAi.getModelsDirectory();
  }
}
