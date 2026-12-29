// SPDX-License-Identifier: GPL-2.0-or-later
// O(1) accepted-step, time-weighted measurement of simple periodic waveforms.
// Cycle markers are falling departures from a local maximum. Not an FFT,
// general fundamental-frequency detector, or calibrated hardware meter.
export class CircuitSimMeterWindow {
    rms=0; mean=0; min=0; max=0; period=0; frequency=0;
    pulseWidth=0; dutyCycle=0;
    private time=NaN; private value=0; private lastChange=NaN;
    private direction=0; private peakTime=NaN; private troughTime=NaN;
    private duration=0; private area=0; private square=0;
    private low=Infinity; private high=-Infinity;
    private hasCycle=false;
    reset(): void {
        this.rms=this.mean=this.min=this.max=this.period=this.frequency=this.pulseWidth=this.dutyCycle=0;
        this.time=this.lastChange=this.peakTime=this.troughTime=NaN;
        this.value=0; this.direction=0; this.duration=this.area=this.square=0;
        this.low=Infinity; this.high=-Infinity; this.hasCycle=false;
    }
    private begin(t:number,v:number):void {
        this.duration=this.area=this.square=0; this.low=this.high=v;
        this.peakTime=t; this.troughTime=NaN;
    }
    sample(t:number,v:number):void {
        if(!Number.isFinite(t)||!Number.isFinite(v))return;
        if(t===this.time)return;
        if(t<this.time)this.reset();
        if(!Number.isFinite(this.time)){
            this.time=this.lastChange=t;this.value=v;
            this.low=this.high=this.min=this.max=this.mean=v;this.rms=Math.abs(v);return;
        }
        const dt=t-this.time,prev=this.value;
        const eps=1e-10*Math.max(1,Math.abs(v),Math.abs(prev));
        const dir=v>prev+eps?1:v<prev-eps?-1:0;
        this.duration+=dt;this.area+=dt*v;this.square+=dt*v*v;
        this.low=Math.min(this.low,v);this.high=Math.max(this.high,v);
        if(dir!==0)this.lastChange=t;
        if(dir===1&&this.direction===-1)this.troughTime=t;
        if(dir===-1&&this.direction===1){
            if(Number.isFinite(this.peakTime)&&Number.isFinite(this.troughTime)&&this.duration>0){
                const period=t-this.peakTime;
                this.rms=Math.sqrt(Math.max(0,this.square/this.duration));
                this.mean=this.area/this.duration;
                this.min=this.low;this.max=this.high;this.period=period;this.frequency=1/period;
                this.pulseWidth=t-this.troughTime;
                this.dutyCycle=Math.min(1,Math.max(0,this.pulseWidth/period));
                this.hasCycle=true;
            }
            this.begin(t,v);
            this.high=Math.max(v,prev);
        }
        if(!this.hasCycle&&this.duration>0){
            this.rms=Math.sqrt(Math.max(0,this.square/this.duration));
            this.mean=this.area/this.duration;this.min=this.low;this.max=this.high;
        }
        // A stopped or genuinely constant signal must not retain an old AC
        // reading. Keep a multi-period grace interval for normal flat pulses.
        // Before the first complete cycle there is no justified period
        // estimate. A long first plateau may be a slow pulse, so retain
        // the acquisition state until a full cycle has been observed.
        if(this.hasCycle&&t-this.lastChange>Math.max(.1,2.5*this.period)){
            this.rms=Math.abs(v);this.mean=this.min=this.max=v;
            this.period=this.frequency=this.pulseWidth=this.dutyCycle=0;
            this.hasCycle=false;this.direction=0;
            this.duration=this.area=this.square=0;this.low=this.high=v;
            this.peakTime=this.troughTime=NaN;
        }else if(dir!==0)this.direction=dir;
        this.time=t;this.value=v;
    }
}
