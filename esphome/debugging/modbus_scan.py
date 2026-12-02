#!/usr/bin/env python3
"""Modbus-scan vanaf de Mac: test de DULCOPOOL Pro zonder ESP32.

Hardware: USB-TTL-adapter + H28 (RS-485, automatische richting) of een USB-RS485-stick.
  USB-TTL TXD -> H28 RXD, RXD -> TXD, GND -> GND, +3,3V -> VCC
  H28 A+ -> klem 31, B- -> klem 32, GND -> klem 18

Gebruik (pyserial zit in de Python van ESPHome):
  /opt/homebrew/opt/esphome/libexec/bin/python modbus_scan.py            # poort zoeken
  /opt/homebrew/opt/esphome/libexec/bin/python modbus_scan.py /dev/cu.usbserial-XXXX
  ... modbus_scan.py /dev/cu.usbserial-XXXX --snel    # alleen 19200 8N2 adres 1, herhaald

Probeert 19200/9600/38400/57600/115200/4800 baud, 8N2/8E1/8O1/8N1 en adressen 1..10 en vraagt
telkens register 41001 (FC03, 2 registers). Elke ontvangen byte wordt getoond.
"""
import sys
import time

import serial
from serial.tools import list_ports

SNELHEDEN = [19200, 9600, 38400, 57600, 115200, 4800]
FORMATEN = [  # (naam, pariteit, stopbits)
    ("8N2", serial.PARITY_NONE, serial.STOPBITS_TWO),
    ("8E1", serial.PARITY_EVEN, serial.STOPBITS_ONE),
    ("8O1", serial.PARITY_ODD, serial.STOPBITS_ONE),
    ("8N1", serial.PARITY_NONE, serial.STOPBITS_ONE),
]
ADRESSEN = range(1, 11)


def crc16(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


def vraag(adres: int) -> bytes:
    pdu = bytes([adres, 0x03, 0x03, 0xE8, 0x00, 0x02])  # register 41001 = adres 1000 = 0x03E8
    c = crc16(pdu)
    return pdu + bytes([c & 0xFF, c >> 8])


def probeer(poort: serial.Serial, adres: int) -> bytes:
    poort.reset_input_buffer()
    v = vraag(adres)
    poort.write(v)
    poort.flush()
    eind = time.time() + 0.5
    rx = b""
    while time.time() < eind:
        rx += poort.read(64)
        if len(rx) >= 9:
            break
    # Een USB-TTL + H28 kan de eigen vraag terugsturen (echo); die eruit halen.
    if rx.startswith(v):
        rx = rx[len(v):]
    return rx


def beoordeel(rx: bytes, adres: int) -> str:
    if len(rx) >= 5 and rx[0] == adres and crc16(rx[:-2]) == (rx[-2] | rx[-1] << 8):
        return "FOUTMELDING van de regelaar (maar hij antwoordt!)" if rx[1] & 0x80 else "GELDIG ANTWOORD"
    return "onleesbare bytes (bus leeft, instelling klopt niet)"


def main() -> None:
    if len(sys.argv) < 2:
        print("Seriële poorten:")
        for p in list_ports.comports():
            print(f"  {p.device:30} {p.description}")
        print("\nGebruik: modbus_scan.py <poort> [--snel]")
        return
    naam = sys.argv[1]
    snel = "--snel" in sys.argv
    gevonden = []
    with serial.Serial(naam, timeout=0.05) as poort:
        if snel:
            poort.baudrate, poort.parity, poort.stopbits = 19200, serial.PARITY_NONE, serial.STOPBITS_TWO
            print("19200 8N2, adres 1, elke seconde (Ctrl+C om te stoppen)")
            while True:
                rx = probeer(poort, 1)
                print(time.strftime("%H:%M:%S"), rx.hex(" ").upper() or "geen antwoord",
                      f"-> {beoordeel(rx, 1)}" if rx else "")
                time.sleep(1)
        for snelheid in SNELHEDEN:
            for fnaam, pariteit, stop in FORMATEN:
                poort.baudrate, poort.parity, poort.stopbits = snelheid, pariteit, stop
                print(f"{snelheid:>6} {fnaam}: ", end="", flush=True)
                for adres in ADRESSEN:
                    rx = probeer(poort, adres)
                    if rx:
                        oordeel = beoordeel(rx, adres)
                        print(f"\n   adres {adres}: {rx.hex(' ').upper()} -> {oordeel}", end="")
                        gevonden.append(f"{snelheid} {fnaam} adres {adres}: {oordeel}")
                    else:
                        print(".", end="", flush=True)
                print()
    print("\nResultaat:", "\n  ".join(["", *gevonden]) if gevonden else "geen enkel antwoord")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
