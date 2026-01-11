# Training Dataset

This directory contains training images for the waste bin classification model.

## Directory Structure

```
dataset/
├── clean/              # Images of clean/empty bins
├── partially_full/     # Images of partially full bins
├── overflowing/        # Images of overflowing bins
└── damaged/            # Images of damaged bins
```

## Adding Training Data

1. **Collect images** from:
   - Manual collection
   - Public datasets (Kaggle, etc.)
   - Existing reports (after verification)

2. **Place images** in the appropriate class folder:
   - Clean bins → `clean/`
   - Partially full bins → `partially_full/`
   - Overflowing bins → `overflowing/`
   - Damaged bins → `damaged/`

3. **Supported formats:** `.jpg`, `.jpeg`, `.png`

## Data Collection Guidelines

- **Minimum:** ~50-100 images per class for basic training
- **Recommended:** 200+ images per class for better accuracy
- **Quality:** Clear, well-lit images showing the bin condition
- **Diversity:** Include different bin types, locations, lighting conditions

## Retraining

After collecting verified reports from volunteers, you can:
1. Export verified images from the database
2. Organize them into these class folders
3. Retrain the model using `ml_service/train_model.py`
