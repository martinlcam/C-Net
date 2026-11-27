import { DashPage } from "../_components/dash-page"
import { ColorConverter } from "./_components/color-converter"
import { HashComparator } from "./_components/hash-comparator"
import { ImageCompressor } from "./_components/image-compressor"
import { JwtDecoder } from "./_components/jwt-decoder"
import { PasswordGenerator } from "./_components/password-generator"
import { QrGenerator } from "./_components/qr-generator"
import { TimestampConverter } from "./_components/timestamp-converter"
import { YtConverter } from "./_components/yt-converter"

export default function UtilitiesPage() {
  return (
    <DashPage title="Utilities" note="Tools">
      <div className="space-y-3 pb-6">
        <YtConverter />
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <QrGenerator />
          <PasswordGenerator />
          <HashComparator />
          <ImageCompressor />
          <TimestampConverter />
          <ColorConverter />
          <JwtDecoder />
        </div>
      </div>
    </DashPage>
  )
}
