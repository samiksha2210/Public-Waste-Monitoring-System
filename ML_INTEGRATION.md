# ML Integration Guide

This document explains how the Machine Learning classification feature is integrated into the waste monitoring system.

## Architecture Overview

The ML service is a **separate microservice** that runs independently from the Node.js backend:

```
┌─────────────┐         ┌──────────────┐         ┌─────────────┐
│   Client    │────────│  Node.js API  │────────│  ML Service │
│  (React)    │         │  (Express)   │         │  (FastAPI)  │
└─────────────┘         └──────────────┘         └─────────────┘
                              │                          │
                              │                          │
                              ▼                          ▼
                        ┌──────────┐              ┌──────────┐
                        │ SQLite   │              │ PyTorch  │
                        │ Database │              │  Model   │
                        └──────────┘              └──────────┘
```

## Workflow

1. **Citizen uploads photo** → Image saved to `server/uploads/`
2. **Node.js backend** receives report with `photo_url`
3. **Backend calls ML service** → Sends image path to `http://localhost:8000/predict-bin-status`
4. **ML service** loads image, runs inference, returns prediction
5. **Backend stores** both user-reported status AND ML prediction in database
6. **Volunteer verifies** → Final decision (ML is advisory only)

## Database Schema

The `reports` table includes ML prediction fields:

```sql
ml_predicted_status TEXT    -- ML predicted class: clean, partially_full, overflowing, damaged
ml_confidence        REAL    -- Confidence score (0.0 to 1.0)
```

## Human-in-the-Loop Design

**Key Principle:** ML predictions are **advisory only**. Volunteers make the final verification decision.

- ML predictions help volunteers prioritize reports
- High-confidence predictions can speed up verification
- Low-confidence predictions flag uncertain cases
- Volunteer-verified reports serve as ground-truth for retraining

## Retraining Pipeline

1. **Collect verified reports** from volunteers
2. **Export images** from `server/uploads/` based on verified status
3. **Organize into** `dataset/` class folders:
   - `dataset/clean/`
   - `dataset/partially_full/`
   - `dataset/overflowing/`
   - `dataset/damaged/`
4. **Retrain model** using `ml_service/train_model.py`
5. **Deploy new model** by replacing `bin_classifier.pth`

## Configuration

### Environment Variables

**Node.js Backend:**
- `ML_SERVICE_URL` - ML service endpoint (default: `http://localhost:8000`)

**ML Service:**
- Service runs on port 8000 by default
- Model path: `ml_service/bin_classifier.pth`

### Error Handling

- If ML service is unavailable, reports are still created (ML fields set to NULL)
- Backend logs errors but doesn't fail the request
- Frontend can display ML predictions when available

## API Integration

### Node.js Backend → ML Service

```javascript
// In server/index.js
const mlPrediction = await predictBinStatus(imagePath);
// Returns: { predicted_status: "overflowing", confidence: 0.95 }
// Or: null if service unavailable
```

### Response Format

When a report is created with ML prediction:

```json
{
  "id": 123,
  "message": "Report submitted. Awaiting volunteer verification.",
  "ml_prediction": {
    "predicted_status": "overflowing",
    "confidence": 0.95
  }
}
```

## Testing

1. **Start ML service:**
   ```bash
   cd ml_service
   python inference_service.py
   ```

2. **Test prediction:**
   ```bash
   curl -X POST http://localhost:8000/predict-bin-status \
     -H "Content-Type: application/json" \
     -d '{"image_path": "/absolute/path/to/test_image.jpg"}'
   ```

3. **Create report with photo** via frontend or API
4. **Check database** for `ml_predicted_status` and `ml_confidence` fields

## Production Considerations

- **Model versioning:** Track model versions in database
- **A/B testing:** Compare ML-assisted vs manual verification times
- **Monitoring:** Log prediction accuracy vs volunteer decisions
- **Scaling:** ML service can be containerized and scaled independently
- **GPU support:** Enable CUDA for faster inference in production

## Troubleshooting

**ML service not responding:**
- Check if service is running: `curl http://localhost:8000/health`
- Verify model file exists: `ls ml_service/bin_classifier.pth`
- Check logs for errors

**Low prediction accuracy:**
- Collect more training data
- Ensure balanced dataset across classes
- Retrain with more epochs
- Consider data augmentation

**Slow inference:**
- Use GPU if available (CUDA)
- Optimize image preprocessing
- Consider model quantization for faster inference
