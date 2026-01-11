"""
FastAPI service for waste bin image classification.
Loads trained model and provides inference endpoint.
"""

import torch
import torch.nn as nn
from torchvision import transforms, models
from PIL import Image
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from pathlib import Path
import os

# Configuration
MODEL_PATH = Path(__file__).parent / "bin_classifier.pth"
NUM_CLASSES = 4
CLASSES = ["clean", "partially_full", "overflowing", "damaged"]
INPUT_SIZE = 224
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

app = FastAPI(title="Waste Bin Classification Service")

# Global model variable
model = None


class PredictionRequest(BaseModel):
    image_path: str


class PredictionResponse(BaseModel):
    predicted_status: str
    confidence: float


def create_model():
    """Create MobileNetV2 model architecture (same as training)."""
    model = models.mobilenet_v2(weights=None)  # No pretrained weights needed for inference
    model.classifier = nn.Sequential(
        nn.Dropout(0.2),
        nn.Linear(model.last_channel, NUM_CLASSES)
    )
    return model


def load_model():
    """Load trained model from disk."""
    global model
    
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model not found at {MODEL_PATH}. "
            "Please train the model first using train_model.py"
        )
    
    print(f"Loading model from {MODEL_PATH}...")
    
    # Create model architecture
    model = create_model()
    model = model.to(DEVICE)
    
    # Load weights
    checkpoint = torch.load(MODEL_PATH, map_location=DEVICE)
    model.load_state_dict(checkpoint['model_state_dict'])
    model.eval()
    
    print(f"Model loaded successfully. Device: {DEVICE}")
    print(f"Classes: {checkpoint.get('classes', CLASSES)}")
    
    return model


def preprocess_image(image_path: str) -> torch.Tensor:
    """Preprocess image for inference."""
    if not os.path.exists(image_path):
        raise FileNotFoundError(f"Image not found: {image_path}")
    
    try:
        image = Image.open(image_path).convert("RGB")
    except Exception as e:
        raise ValueError(f"Error loading image: {e}")
    
    # Apply same transforms as training (without augmentation)
    transform = transforms.Compose([
        transforms.Resize((INPUT_SIZE, INPUT_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
    ])
    
    image_tensor = transform(image).unsqueeze(0)  # Add batch dimension
    return image_tensor.to(DEVICE)


@app.on_event("startup")
async def startup_event():
    """Load model when service starts."""
    global model
    try:
        model = load_model()
    except FileNotFoundError as e:
        print(f"Warning: {e}")
        print("Service will start but predictions will fail until model is trained.")


@app.get("/")
async def root():
    """Health check endpoint."""
    return {
        "service": "Waste Bin Classification Service",
        "status": "running",
        "model_loaded": model is not None
    }


@app.get("/health")
async def health():
    """Health check with model status."""
    return {
        "status": "healthy",
        "model_loaded": model is not None,
        "device": str(DEVICE)
    }


@app.post("/predict-bin-status", response_model=PredictionResponse)
async def predict_bin_status(request: PredictionRequest):
    """
    Predict bin status from image.
    
    Args:
        request: PredictionRequest with image_path
        
    Returns:
        PredictionResponse with predicted_status and confidence
    """
    if model is None:
        raise HTTPException(
            status_code=503,
            detail="Model not loaded. Please train the model first."
        )
    
    try:
        # Preprocess image
        image_tensor = preprocess_image(request.image_path)
        
        # Run inference
        with torch.no_grad():
            outputs = model(image_tensor)
            probabilities = torch.softmax(outputs, dim=1)
            confidence, predicted_idx = torch.max(probabilities, 1)
        
        predicted_class = CLASSES[predicted_idx.item()]
        confidence_score = confidence.item()
        
        return PredictionResponse(
            predicted_status=predicted_class,
            confidence=confidence_score
        )
    
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
