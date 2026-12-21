/**
 * Configuration Service
 *
 * Handles all configuration-related calls through the platform adapter.
 * Pure 1-to-1 wrapper - no error handling changes, exact same behavior as direct invoke calls.
 */

import { getPlatform } from '@/platform';
import type { TranscriptModelProps } from '@/components/TranscriptSettings';
import type {
  ConfigActionResult,
  CustomOpenAIConfig,
  ModelConfig,
  RecordingPreferences,
  TestConnectionResult,
} from '@/types/platform';

export type { CustomOpenAIConfig, ModelConfig, RecordingPreferences };

/**
 * Configuration Service
 * Singleton service for managing app configuration
 */
export class ConfigService {
  /**
   * Get saved transcript model configuration
   * @returns Promise with { provider, model, apiKey }
   */
  async getTranscriptConfig(): Promise<TranscriptModelProps> {
    const platform = await getPlatform();
    return platform.settings.getTranscriptConfig();
  }

  /**
   * Get saved summary model configuration
   * @returns Promise with { provider, model, whisperModel }
   */
  async getModelConfig(): Promise<ModelConfig> {
    const platform = await getPlatform();
    return platform.settings.getModelConfig();
  }

  /**
   * Get saved audio device preferences
   * @returns Promise with { preferred_mic_device, preferred_system_device }
   */
  async getRecordingPreferences(): Promise<RecordingPreferences> {
    const platform = await getPlatform();
    return platform.settings.getRecordingPreferences();
  }

  /**
   * Get custom OpenAI configuration
   * @returns Promise with CustomOpenAIConfig or null if not configured
   */
  async getCustomOpenAIConfig(): Promise<CustomOpenAIConfig | null> {
    const platform = await getPlatform();
    return platform.settings.getCustomOpenAIConfig();
  }

  /**
   * Save custom OpenAI configuration
   * @param config - CustomOpenAIConfig to save
   * @returns Promise with result status
   */
  async saveCustomOpenAIConfig(config: CustomOpenAIConfig): Promise<ConfigActionResult> {
    const platform = await getPlatform();
    return platform.settings.saveCustomOpenAIConfig(config);
  }

  /**
   * Test custom OpenAI connection
   * @param endpoint - API endpoint URL
   * @param apiKey - Optional API key
   * @param model - Model name
   * @returns Promise with test result
   */
  async testCustomOpenAIConnection(
    endpoint: string,
    apiKey: string | null,
    model: string
  ): Promise<TestConnectionResult> {
    const platform = await getPlatform();
    return platform.settings.testCustomOpenAIConnection(endpoint, apiKey, model);
  }
}

// Export singleton instance
export const configService = new ConfigService();
