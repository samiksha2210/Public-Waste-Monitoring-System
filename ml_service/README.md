# ML Service for Waste Bin Classification

This microservice provides image classification for waste bin conditions using a PyTorch-based deep learning model.

## Setup

1. **Install dependencies:**
   ```bash
   cd ml_service
   pip install -r requirements.txt
   ```

2. **Prepare training data:**
   - Add training images to `../dataset/` directory:
     - `dataset/clean/` - Images of clean bins
     - `dataset/partially_full/` - Images of partially full bins
     - `dataset/overflowing/` - Images of overflowing bins
     - `dataset/damaged/` - Images of damaged bins
   - Supported formats: `.jpg`, `.jpeg`, `.png`

3. **Train the model:**
   ```bash
   python train_model.py
   ```
   This will create `bin_classifier.pth` in the `ml_service/` directory.

4. **Start the inference service:**
   ```bash
   python inference_service.py
   ```
   Or using uvicorn directly:
   ```bash
   uvicorn inference_service:app --host 0.0.0.0 --port 8000
   ```

## API Endpoints

### Health Check
- `GET /` - Service status
- `GET /health` - Detailed health check with model status

### Prediction
- `POST /predict-bin-status`
  - Request body:
    ```json
    {
      "image_path": "/absolute/path/to/image.jpg"
    }
    ```
  - Response:
    ```json
    {
      "predicted_status": "overflowing",
      "confidence": 0.95
    }
    ```

## Model Architecture

- **Base Model:** MobileNetV2 (transfer learning)
- **Input Size:** 224×224 RGB
- **Output Classes:** clean, partially_full, overflowing, damaged
- **Activation:** Softmax for probability distribution

## Integration with Node.js Backend

The Node.js backend calls this service at `http://localhost:8000/predict-bin-status` when a new report is created with an image.
