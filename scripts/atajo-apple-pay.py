#!/usr/bin/env python3
"""Arma y firma el atajo que ofrece la app en Herramientas → Atajos.

    scripts/atajo-apple-pay.py

La firma la hace Apple con la sesión de iCloud de la Mac; sin firmar, el iPhone
no lo importa. Hay que volver a generarlo si cambia la acción «Registrar pago»
(`native/PaymentShortcut.swift`), el id de la app o el equipo que la firma.

El disparador va incluido, pero la firma de macOS 26 lo descarta (los atajos con
automatización adentro son de iOS 27): por eso la app pide agregar «Wallet» a mano.
"""
import base64
import plistlib
import subprocess
import tempfile
from pathlib import Path

BUNDLE_ID = "dev.wxlter.budget.prueba"
TEAM_ID = "YHR93LCC53"
INTENT = "RegisterPaymentIntent"
TRIGGER = "WFWalletTransactionTrigger"
OUTPUT = Path(__file__).parent.parent / "src" / "lib" / "paymentShortcutFile.ts"


def from_transaction(prop):
    """Un campo de texto con ese dato de la transacción."""
    return {
        "WFSerializationType": "WFTextTokenString",
        "Value": {
            "string": "￼",
            "attachmentsByRange": {
                "{0, 1}": {
                    "Type": "TriggerOutput",
                    "TriggerIdentifier": TRIGGER,
                    "Aggrandizements": [
                        {"Type": "WFPropertyVariableAggrandizement", "PropertyName": prop}
                    ],
                }
            },
        },
    }


trigger = {
    "WFTriggerUUID": "6B0E3B0E-6E0B-4B53-9B0B-0F2B7B1D5A01",
    "WFTriggerIdentifier": TRIGGER,
    "WFTriggerSerializedParameters": {},
}
shortcut = {
    "WFWorkflowClientVersion": "4000",
    "WFWorkflowMinimumClientVersion": 900,
    "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4274264319, "WFWorkflowIconGlyphNumber": 61440},
    "WFWorkflowTypes": [],
    "WFWorkflowInputContentItemClasses": [],
    "WFWorkflowImportQuestions": [],
    "WFWorkflowTriggers": [trigger],
    "WFWorkflowActions": [
        {
            "WFWorkflowActionIdentifier": f"{BUNDLE_ID}.{INTENT}",
            "WFWorkflowActionParameters": {
                "UUID": "0C5B8B0B-9B7C-4B0F-8E59-0D7F7B1D5A02",
                "AppIntentDescriptor": {
                    "TeamIdentifier": TEAM_ID,
                    "BundleIdentifier": BUNDLE_ID,
                    "Name": "porksupuesto",
                    "AppIntentIdentifier": INTENT,
                },
                "amount": from_transaction("Amount"),
                "merchant": from_transaction("Merchant"),
            },
        }
    ],
}

with tempfile.TemporaryDirectory() as tmp:
    raw = Path(tmp) / "atajo.shortcut"
    signed = Path(tmp) / "firmado.shortcut"
    raw.write_bytes(plistlib.dumps(shortcut, fmt=plistlib.FMT_BINARY))
    subprocess.run(
        ["shortcuts", "sign", "--mode", "anyone", "--input", raw, "--output", signed], check=True
    )
    content = base64.b64encode(signed.read_bytes()).decode()

OUTPUT.write_text(
    "/** Generado por `scripts/atajo-apple-pay.py`: el atajo firmado, en base64. */\n"
    f"export const PAYMENT_SHORTCUT_BASE64 =\n  '{content}';\n"
)
print(OUTPUT, OUTPUT.stat().st_size, "bytes")
