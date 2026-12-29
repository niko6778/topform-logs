for f in tools/*.mjs; do node --check $f && echo "GOT ok $f"; done; node --check lab/_sunder.js && echo "GOT ok site"; node lab/upd.mjs
