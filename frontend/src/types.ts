export interface HealthResponse {
  status: string;
  model_id: string;
  roboflow_configured: boolean;
  mock_mode: boolean;
}

export interface ImageMetrics {
  width: number;
  height: number;
  mean_brightness: number;
  std_deviation: number;
  contrast: number;
}

export interface AnalyzeResponse {
  label: string;
  confidence: number;
  probabilities: Record<string, number>;
  source: 'roboflow' | 'mock' | string;
  enhanced_image: string;
  edge_image: string;
  histogram: number[];
  metrics: ImageMetrics;
  processing_steps: string[];
}

export type ErrorKind =
  | 'invalid_file'
  | 'missing_key'
  | 'backend_unavailable'
  | 'server_error';

export interface UiError {
  kind: ErrorKind;
  message: string;
}
