'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { getPlatform } from '@/platform';
import { toast } from 'sonner';

/**
 * Ollama download state synchronized with backend
 * This context provides persistent download state that survives component unmounts,
 * solving:
 * 1. Lost progress when modal closes
 * 2. Duplicate download requests
 * 3. No feedback for background downloads
 */

interface OllamaDownloadState {
  downloadProgress: Map<string, number>;  // modelName -> progress (0-100)
  downloadingModels: Set<string>;         // Set of model names currently downloading
}

interface OllamaDownloadContextType extends OllamaDownloadState {
  isDownloading: (modelName: string) => boolean;
  getProgress: (modelName: string) => number | undefined;
}

const OllamaDownloadContext = createContext<OllamaDownloadContextType | null>(null);

export const useOllamaDownload = () => {
  const context = useContext(OllamaDownloadContext);
  if (!context) {
    throw new Error('useOllamaDownload must be used within an OllamaDownloadProvider');
  }
  return context;
};

export function OllamaDownloadProvider({ children }: { children: React.ReactNode }) {
  const [downloadProgress, setDownloadProgress] = useState<Map<string, number>>(new Map());
  const [downloadingModels, setDownloadingModels] = useState<Set<string>>(new Set());

  /**
   * Set up event listeners for download progress
   * These persist for the lifetime of the app, unlike modal-scoped listeners
   */
  useEffect(() => {
    console.log('[OllamaDownloadContext] Setting up event listeners');
    let disposed = false;
    const unsubscribers: (() => void)[] = [];
    const releaseAll = () => {
      unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
    };

    const setupListeners = async () => {
      try {
        const platform = await getPlatform();
        if (disposed) return;

        // Download progress
        const unlistenProgress = await platform.models.ollama.onDownloadProgress(
          (event) => {
            const { modelName, progress } = event;
            console.log(`🔵 [OllamaDownloadContext] Progress for ${modelName}: ${progress}%`);

            setDownloadProgress(prev => {
              const newProgress = new Map(prev);
              newProgress.set(modelName, progress);
              return newProgress;
            });

            // Add to downloading set if not already there
            setDownloadingModels(prev => {
              if (prev.has(modelName)) return prev;
              const newSet = new Set(prev);
              newSet.add(modelName);
              return newSet;
            });
          }
        );
        if (disposed) {
          unlistenProgress();
          return;
        }
        unsubscribers.push(unlistenProgress);

        // Download complete
        const unlistenComplete = await platform.models.ollama.onDownloadComplete(
          (event) => {
            const { modelName } = event;
            console.log(`✅ [OllamaDownloadContext] Download complete for ${modelName}`);

            toast.success(`Model ${modelName} downloaded!`, {
              description: 'Model is now ready to use',
              duration: 4000
            });

            // Clear progress and remove from downloading set
            setDownloadProgress(prev => {
              const newProgress = new Map(prev);
              newProgress.delete(modelName);
              return newProgress;
            });

            setDownloadingModels(prev => {
              const newSet = new Set(prev);
              newSet.delete(modelName);
              return newSet;
            });
          }
        );
        if (disposed) {
          releaseAll();
          unlistenComplete();
          return;
        }
        unsubscribers.push(unlistenComplete);

        // Download error
        const unlistenError = await platform.models.ollama.onDownloadError(
          (event) => {
            const { modelName, error } = event;
            console.error(`❌ [OllamaDownloadContext] Download error for ${modelName}:`, error);

            toast.error(`Download failed: ${modelName}`, {
              description: error,
              duration: 6000
            });

            // Clear progress and remove from downloading set
            setDownloadProgress(prev => {
              const newProgress = new Map(prev);
              newProgress.delete(modelName);
              return newProgress;
            });

            setDownloadingModels(prev => {
              const newSet = new Set(prev);
              newSet.delete(modelName);
              return newSet;
            });
          }
        );
        if (disposed) {
          releaseAll();
          unlistenError();
          return;
        }
        unsubscribers.push(unlistenError);

        console.log('[OllamaDownloadContext] Event listeners set up successfully');
      } catch (error) {
        console.error('[OllamaDownloadContext] Failed to set up event listeners:', error);
      }
    };

    setupListeners();

    return () => {
      disposed = true;
      console.log('[OllamaDownloadContext] Cleaning up event listeners');
      releaseAll();
    };
  }, []);

  const contextValue: OllamaDownloadContextType = {
    downloadProgress,
    downloadingModels,
    isDownloading: (modelName: string) => downloadingModels.has(modelName),
    getProgress: (modelName: string) => downloadProgress.get(modelName),
  };

  return (
    <OllamaDownloadContext.Provider value={contextValue}>
      {children}
    </OllamaDownloadContext.Provider>
  );
}
