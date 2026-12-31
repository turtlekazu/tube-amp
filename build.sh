#!/bin/sh
# needs a rustc with the wasm32-unknown-unknown target
set -e
cd "$(dirname "$0")"
${RUSTC:-rustc} --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat -C panic=abort -C strip=symbols -C target-feature=+simd128 -o site/amp.wasm dsp/lib.rs
ls -l site/amp.wasm
