// SPDX-License-Identifier: GPL-2.0-or-later
// Observed serialization IDs, not enum ordinals.
// Evidence: docs/vsp-scope-evidence.md; restricted to codes present in our samples.
export function scopeProperty(code){
 if(code===0)return {quantity:'voltage',unit:'V',measurementStatus:'verified-apk-0.3.20.2'};
 if(code===3)return {quantity:'current',unit:'A',measurementStatus:'verified-apk-0.3.20.2'};
 return {quantity:null,unit:null,measurementStatus:'unverified-property-code'};
}
