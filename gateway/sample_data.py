"""Pseudonymous care configurations; no fabricated measurements or dose history."""

DEVICE_IDS = tuple(f"PB{i:02}" for i in range(1, 7))


def seed_care_dataset(db):
    db.execute("INSERT OR IGNORE INTO app_settings VALUES ('dataset_profile','care-training-v1')")
    catalog = [
        ("MED001", "Vitamin C"),
        ("MED002", "Vitamin D3"),
        ("MED003", "Canxi"),
        ("MED004", "Vitamin B12"),
    ]
    db.executemany("INSERT OR IGNORE INTO medication_catalog VALUES (?,?)", catalog)
    for i, device in enumerate(DEVICE_IDS, 1):
        patient = f"P{i:03}"
        label = f"Khu {'A' if i <= 3 else 'B'} · Phòng {100 + i} · Hồ sơ {i:02}"
        db.execute(
            "INSERT OR IGNORE INTO devices(device_id,patient_id) VALUES (?,?)", (device, patient)
        )
        if db.execute("SELECT patient_id FROM devices WHERE device_id=?", (device,)).fetchone()[0] != patient:
            continue
        db.execute("INSERT OR IGNORE INTO patients VALUES (?,?)", (patient, label))
        meds = (
            ("MED001", "MED002", "MED003")
            if i == 1
            else tuple(catalog[(i + j) % 4][0] for j in range(3))
        )
        for slot, med in enumerate(meds, 1):
            db.execute(
                "INSERT OR IGNORE INTO slot_assignments(device_id,slot_id,patient_id,medication_code) VALUES (?,?,?,?)",
                (device, slot, patient, med),
            )
        # PB01 stays compatible with the checked-in Wokwi firmware.
        for n, (slot, hour, minute) in enumerate(
            [(1, 8, 0), (1, 14, 0), (2, 9, 0), (3, 20, 0)], 1
        ):
            sid = f"S{n}" if i == 1 else f"{device}_S{n}"
            offset = 0 if i == 1 else (i - 1) * 5
            db.execute(
                "INSERT OR IGNORE INTO schedules(schedule_id,device_id,slot_id,medication_code,hour,minute,on_time_window_minutes,late_tracking_window_minutes) "
                "SELECT ?,device_id,slot_id,medication_code,?,?,15,240 FROM slot_assignments WHERE device_id=? AND slot_id=? AND patient_id=?",
                (sid, hour, minute + offset, device, slot, patient),
            )
        for slot in (1, 2, 3):
            db.execute("UPDATE slot_assignments SET sample_quantity=? WHERE device_id=? AND slot_id=? AND sample_quantity IS NULL",
                       (4 + (i - 1 + slot) % 5, device, slot))
    for (code, name), (strength, form) in zip(catalog, [
        ("500 mg", "Viên nén"), ("1.000 IU", "Viên nang mềm"),
        ("500 mg", "Viên nén"), ("500 µg", "Viên nén"),
    ]):
        db.execute(
            "INSERT OR IGNORE INTO medication_barcodes(barcode,medication_code,strength,dosage_form,description) "
            "SELECT ?,medication_code,?,?,? FROM medication_catalog WHERE medication_code=? AND label=?",
            ("BOX-" + code, strength, form, "Bao bì mẫu nội bộ", code, name),
        )
