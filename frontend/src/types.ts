export interface HealthResponse {
  status: string;
  ai_provider: string;
  pathology_model: string;
  pathology_model_loaded: boolean;
  segmentation_model_loaded: boolean;
  models_loading: boolean;
  model_load_error: string | null;
  mock_mode: boolean;
}

export interface ImageMetrics {
  width: number;
  height: number;
  mean_brightness: number;
  std_deviation: number;
  contrast: number;
}

export interface PathologyScoreItem {
  key: string;
  arabic_name: string;
  score: number;
  band: 'low' | 'moderate' | 'elevated' | string;
  band_label: string;
  arabic_description: string;
  pneumonia_related: boolean;
}

export interface ModelInfo {
  ai_provider: string;
  pathology_model: string;
  source: string;
  mock: boolean;
}

export interface AnalyzeResponse {
  status: 'INVALID_IMAGE' | 'COMPLETED';
  rejection_reason: string | null;
  pathology_scores: PathologyScoreItem[];
  pneumonia_related_scores: PathologyScoreItem[];
  summary: string | null;
  limitations: string | null;
  recommendation: string | null;
  original_image: string;
  enhanced_image: string;
  edge_image: string;
  histogram: number[];
  metrics: ImageMetrics;
  processing_steps: string[];
  model_info: ModelInfo;
}

export type ErrorKind =
  | 'invalid_file'
  | 'model_unavailable'
  | 'backend_unavailable'
  | 'server_error';

export interface UiError {
  kind: ErrorKind;
  message: string;
}
