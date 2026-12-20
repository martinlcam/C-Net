#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "synth.h"
/* usage: harness script.txt out.f32 ; script lines: frame cmd value [value2]
   cmds: on note, off note, hz x, restore, vowel v, voice v, glide v, vib v, vibrate v, bend st,
   asp v, att s, dec s, sus v, rel s, uni n, det c, spread v, mix v, rate v, level v, end */
int main(int argc, char **argv) {
  FILE *f = fopen(argv[1], "r"); FILE *o = fopen(argv[2], "wb");
  float sr = argc > 3 ? atof(argv[3]) : 48000.0f;
  MonkSynthEngine *s = monk_synth_new(sr);
  float L[256], R[256], buf[512];
  long pos = 0; char cmd[32]; long fr; double v;
  while (fscanf(f, "%ld %31s %lf", &fr, cmd, &v) == 3) {
    while (pos < fr) {
      long n = fr - pos; if (n > 256) n = 256;
      monk_synth_process(s, L, R, (uint32_t)n);
      for (long i = 0; i < n; i++) { buf[2*i] = L[i]; buf[2*i+1] = R[i]; }
      fwrite(buf, sizeof(float), 2*n, o); pos += n;
    }
    float x = (float)v;
    if (!strcmp(cmd,"on")) monk_synth_note_on(s,(uint8_t)v,1.0f);
    else if (!strcmp(cmd,"off")) monk_synth_note_off(s,(uint8_t)v);
    else if (!strcmp(cmd,"hz")) monk_synth_set_pitch_hz(s,x);
    else if (!strcmp(cmd,"restore")) monk_synth_restore_note_stack(s);
    else if (!strcmp(cmd,"vowel")) monk_synth_set_vowel(s,x);
    else if (!strcmp(cmd,"voice")) monk_synth_set_voice(s,x);
    else if (!strcmp(cmd,"glide")) monk_synth_set_glide(s,x);
    else if (!strcmp(cmd,"vib")) monk_synth_set_vibrato(s,x);
    else if (!strcmp(cmd,"vibrate")) monk_synth_set_vibrato_rate(s,x);
    else if (!strcmp(cmd,"bend")) monk_synth_set_pitch_bend(s,x);
    else if (!strcmp(cmd,"asp")) monk_synth_set_aspiration(s,x);
    else if (!strcmp(cmd,"att")) monk_synth_set_attack(s,x);
    else if (!strcmp(cmd,"dec")) monk_synth_set_decay(s,x);
    else if (!strcmp(cmd,"sus")) monk_synth_set_sustain(s,x);
    else if (!strcmp(cmd,"rel")) monk_synth_set_release(s,x);
    else if (!strcmp(cmd,"uni")) monk_synth_set_unison(s,(int)v);
    else if (!strcmp(cmd,"det")) monk_synth_set_unison_detune(s,x);
    else if (!strcmp(cmd,"spread")) monk_synth_set_unison_voice_spread(s,x);
    else if (!strcmp(cmd,"mix")) monk_synth_set_delay_mix(s,x);
    else if (!strcmp(cmd,"rate")) monk_synth_set_delay_rate(s,x);
    else if (!strcmp(cmd,"level")) monk_synth_set_level(s,x);
    else if (!strcmp(cmd,"end")) break;
  }
  fclose(o); monk_synth_free(s); return 0;
}
