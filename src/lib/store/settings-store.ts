import { create } from "zustand";
import { toast } from "sonner";
import { getSettings, updateSettings as updateSettingsCmd } from "@/lib/tauri/commands";
import modelConfig from "@/config/agent-models.json";

export type AgentModel = string;

export interface ModelOption {
  value: string;
  label: string;
  icon: "brain" | "lightning";
  description: string;
}

export const MODEL_OPTIONS = modelConfig.models as ModelOption[];
export const DEFAULT_MODEL = modelConfig.defaultModel as string;

export function isAgentModel(value: string): boolean {
  return MODEL_OPTIONS.some((model) => model.value === value);
}

// Back-compat aliases
export type ClaudeModel = AgentModel;
export const isClaudeModel = isAgentModel;

interface SettingsState {
  selectedModel: string;
  useChrome: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  isUpdatingModel: boolean;
  isUpdatingChrome: boolean;
  loadSettings: () => Promise<void>;
  setSelectedModel: (model: string) => Promise<void>;
  setUseChrome: (useChrome: boolean) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>()((set, get) => ({
  selectedModel: DEFAULT_MODEL,
  useChrome: false,
  isLoading: false,
  isInitialized: false,
  isUpdatingModel: false,
  isUpdatingChrome: false,

  loadSettings: async () => {
    if (get().isInitialized) return;

    set({ isLoading: true });
    try {
      const settings = await getSettings();
      set({
        selectedModel: isAgentModel(settings.model) ? settings.model : DEFAULT_MODEL,
        useChrome: settings.useChrome,
        isInitialized: true,
      });
    } catch (error) {
      console.error("Failed to load settings:", error);
      toast.error("Failed to load settings");
    } finally {
      set({ isLoading: false });
    }
  },

  setSelectedModel: async (model: string) => {
    const { useChrome, selectedModel: previousModel } = get();

    set({ isUpdatingModel: true });

    try {
      await updateSettingsCmd(model, useChrome);
      set({ selectedModel: model });

      const modelLabel = MODEL_OPTIONS.find((m) => m.value === model)?.label || model;
      toast.success(`Model updated to ${modelLabel}`);
    } catch (error) {
      console.error("Failed to update model setting:", error);
      set({ selectedModel: previousModel });

      toast.error("Failed to update model", {
        description: "The model selection could not be saved.",
        action: {
          label: "Retry",
          onClick: () => get().setSelectedModel(model),
        },
      });
    } finally {
      set({ isUpdatingModel: false });
    }
  },

  setUseChrome: async (useChrome: boolean) => {
    const { selectedModel, useChrome: previousUseChrome } = get();

    set({ isUpdatingChrome: true });

    try {
      await updateSettingsCmd(selectedModel, useChrome);
      set({ useChrome });
      toast.success(`Browser tools ${useChrome ? "enabled" : "disabled"}`);
    } catch (error) {
      console.error("Failed to update useChrome setting:", error);
      set({ useChrome: previousUseChrome });

      toast.error("Failed to update browser tools setting", {
        description: "The setting could not be saved.",
        action: {
          label: "Retry",
          onClick: () => get().setUseChrome(useChrome),
        },
      });
    } finally {
      set({ isUpdatingChrome: false });
    }
  },
}));
