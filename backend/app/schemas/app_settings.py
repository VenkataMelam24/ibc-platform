from enum import StrEnum

from pydantic import BaseModel


class StockMode(StrEnum):
    BARCODE = "BARCODE"
    QUANTITY = "QUANTITY"


class AppSettingsRead(BaseModel):
    warehouse_enabled: bool
    stock_mode: StockMode = StockMode.BARCODE
    # False = "coming in the next version": the UI shows it locked and the API refuses it.
    warehouse_available: bool = False
    barcode_available: bool = False

    model_config = {"from_attributes": True}


class AppSettingsUpdate(BaseModel):
    warehouse_enabled: bool | None = None
    stock_mode: StockMode | None = None
