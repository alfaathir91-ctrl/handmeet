import { useState, useEffect, useCallback } from 'react';
import { getPlatform } from '@/platform';
import { toast } from 'sonner';
import { TranscriptModelProps } from '@/components/TranscriptSettings';

export type ModalType =
  | 'modelSettings'
  | 'deviceSettings'
  | 'languageSettings'
  | 'modelSelector'
  | 'errorAlert';

interface ModalState {
  modelSettings: boolean;
  deviceSettings: boolean;
  languageSettings: boolean;
  modelSelector: boolean;
  errorAlert: boolean;
}

interface ModalMessages {
  errorAlert: string;
  modelSelector: string;
}

interface UseModalStateReturn {
  modals: ModalState;
  messages: ModalMessages;
  showModal: (name: ModalType, message?: string) => void;
  hideModal: (name: ModalType) => void;
  hideAllModals: () => void;
}

/**
 * Custom hook for managing all modal state and event listeners.
 * Consolidates modal state and event listeners from page.tsx.
 *
 * Features:
 * - Unified modal state management
 * - Event listeners for transcription errors, model downloads
 * - Auto-close on model download completion
 */
export function useModalState(transcriptModelConfig?: TranscriptModelProps): UseModalStateReturn {
  // Modal visibility state
  const [modals, setModals] = useState<ModalState>({
    modelSettings: false,
    deviceSettings: false,
    languageSettings: false,
    modelSelector: false,
    errorAlert: false,
  });

  // Modal messages
  const [messages, setMessages] = useState<ModalMessages>({
    errorAlert: '',
    modelSelector: '',
  });

  // Show modal with optional message
  const showModal = useCallback((name: ModalType, message?: string) => {
    setModals(prev => ({ ...prev, [name]: true }));

    // Set message if provided
    if (message && (name === 'errorAlert' || name === 'modelSelector')) {
      setMessages(prev => ({ ...prev, [name]: message }));
    }
  }, []);

  // Hide modal and clear its message
  const hideModal = useCallback((name: ModalType) => {
    setModals(prev => ({ ...prev, [name]: false }));

    // Clear message when closing
    if (name === 'errorAlert' || name === 'modelSelector') {
      setMessages(prev => ({ ...prev, [name]: '' }));
    }
  }, []);

  // Hide all modals
  const hideAllModals = useCallback(() => {
    setModals({
      modelSettings: false,
      deviceSettings: false,
      languageSettings: false,
      modelSelector: false,
      errorAlert: false,
    });
    setMessages({
      errorAlert: '',
      modelSelector: '',
    });
  }, []);

  // Set up transcription error listener for model loading failures
  useEffect(() => {
    let unlistenFn: (() => void) | undefined;
    let cancelled = false;

    const setupTranscriptionErrorListener = async () => {
      try {
        console.log('Setting up transcription-error listener...');
        const platform = await getPlatform();
        const unsubscribe = await platform.transcripts.onTranscriptionError((error) => {
          console.log('Transcription error received:', error);
          const { userMessage, actionable } = error;

          if (actionable) {
            // This is a model-related error that requires user action
            showModal('modelSelector', userMessage);
          } else {
            // Show toast instead of modal for non-actionable errors (consistent with sidebar)
            // The stable id keeps repeated chunk failures from stacking toasts.
            toast.error('', {
              id: `transcription-error:${userMessage}`,
              description: userMessage,
              duration: 5000,
            });
          }
        });
        if (cancelled) {
          unsubscribe();
        } else {
          unlistenFn = unsubscribe;
        }
        console.log('Transcription error listener setup complete');
      } catch (error) {
        console.error('Failed to setup transcription error listener:', error);
      }
    };

    setupTranscriptionErrorListener();

    return () => {
      cancelled = true;
      console.log('Cleaning up transcription error listener...');
      if (unlistenFn) {
        unlistenFn();
      }
    };
  }, [showModal]);

  // Listen for model download completion to auto-close modal
  useEffect(() => {
    let disposed = false;
    let unlistenWhisper: (() => void) | undefined;

    const setupDownloadListeners = async () => {
      try {
        const platform = await getPlatform();
        const unsubscribe = await platform.models.onWhisperDownloadComplete((event) => {
          const { modelName } = event;
          console.log('[useModalState] Whisper model download complete:', modelName);

          // Auto-close modal if the downloaded model matches the selected one
          if (transcriptModelConfig?.provider === 'localWhisper' && transcriptModelConfig?.model === modelName) {
            toast.success('Model ready! Closing window...', { duration: 1500 });
            setTimeout(() => hideModal('modelSelector'), 1500);
          }
        });
        if (disposed) {
          unsubscribe();
        } else {
          unlistenWhisper = unsubscribe;
        }
      } catch (error) {
        console.error('Failed to setup model download complete listener:', error);
      }
    };

    setupDownloadListeners();

    return () => {
      disposed = true;
      if (unlistenWhisper) {
        unlistenWhisper();
      }
    };
  }, [transcriptModelConfig, hideModal]);

  return {
    modals,
    messages,
    showModal,
    hideModal,
    hideAllModals,
  };
}
