// Copyright 2026 The ChromiumOS Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {Subscription, switchMap, timer} from 'rxjs';
import {DiagnosemeReworkCard} from '../../diagnoseme-rework-card/diagnoseme-rework-card';
import {DiagnosemeReworkCardColumn} from '../../diagnoseme-rework-card-column/diagnoseme-rework-card-column';
import {MauiDialogService} from '../maui-dialog.service';
import {autoAdvanceToCard} from '../maui-scroll.utils';
import {MauiStation2Service} from '../../services/maui-station2.service';
import {MauiDeviceMgmtService} from '../../services/maui-device-mgmt.service';
import {TestPassFailButton} from '../../test-pass-fail-button/test-pass-fail-button';
import {MauiLogFileInfo} from '../../../proto/maui-manufacturing.pb';

@Component({
  selector: 'app-maui-functional-suite',
  standalone: true,
  templateUrl: './maui-functional-suite.html',
  styleUrl: './maui-functional-suite.scss',
  imports: [
    CommonModule,
    DiagnosemeReworkCard,
    DiagnosemeReworkCardColumn,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TestPassFailButton,
  ],
})
export class MauiFunctionalSuiteComponent implements OnInit, OnDestroy {
  @Input() mode: 'smt' | 'fatp_qt0' = 'smt';
  @Input() suiteTitle = 'Maui Functional Verification';
  @Input() suiteSubtitle =
    'System-level functional testing for Maui hardware verification.';
  @Input() nextStageRoute = '/maui-step3';
  @Input() nextStageLabel = 'Go to Next Stage';

  private readonly mauiService = inject(MauiStation2Service);
  private readonly deviceMgmtService = inject(MauiDeviceMgmtService);
  private readonly dialogService = inject(MauiDialogService);
  private readonly cdr = inject(ChangeDetectorRef);

  private readonly subs = new Subscription();

  serialNumber = '';
  lastTestedSerial = '';
  devicePort = '';
  deviceConnected = false;
  deviceProgrammed = false;
  ftdiPid = '';
  statusMessage = 'Scanning USB bus for connected Maui device...';

  get canSaveLogs(): boolean {
    return (
      this.adbTransferPassed &&
      !this.deviceConnected &&
      !this.savingLogs &&
      !this.logsSaved
    );
  }

  // 3-second stabilization delay between operator button click and actual test execution
  stabilizationDelayMs = 3000;

  // Barcode scanner buffer (for FATP QT0 mode)
  private barcodeBuffer = '';
  private lastBarcodeKeyTime = 0;
  scannedBarcode = '';
  barcodeMatches = false;
  barcodeStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  barcodeCheckInProgress = false;
  barcodeCheckFailed = false;
  barcodeMessage = '';
  adbSerial = '';
  ftdiSerial = '';
  dualEndpointsMatch = false;

  // Card 1: Host USB & Console Check
  usbCheckInProgress = false;
  usbCheckPassed = false;
  usbStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  usbSummary = '';
  mcuVersionStr = '';
  pdcAppConfigStr = '';
  card1Orientation = '';
  hostOrientation = '';
  card1Hwrev: number | null = null;
  card1HwrevOk = false;
  card1TempC: number | null = null;
  card1TempOk = false;
  card1GpiosOk = false;
  card1GpioDetails = '';
  card1VoltagesOk = false;
  card1Pp5000Mv = 0;
  card1HostVbusMv = 0;
  card1ChgVbusMv = 0;
  card1VoltageDetails = '';

  // Card 2: Host Cable 180° Flip Test
  replugInProgress = false;
  replugPassed = false;
  replugStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  replugMessage = '';
  card2Orientation = '';
  card2Hwrev: number | null = null;
  card2HwrevOk = false;
  card2TempC: number | null = null;
  card2TempOk = false;
  card2GpiosOk = false;
  card2GpioDetails = '';
  card2VoltagesOk = false;
  card2Pp5000Mv = 0;
  card2HostVbusMv = 0;
  card2ChgVbusMv = 0;
  card2VoltageDetails = '';

  // Card 3: RESET Button Test
  resetBaselineInProgress = false;
  resetBaselineCaptured = false;
  initialUptimeMs = 0;
  resetVerifyInProgress = false;
  resetPassed = false;
  resetStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  resetMessage = '';

  // Card 4: BSL Button Test (ADC Status)
  bslAdcInProgress = false;
  bslPassed = false;
  bslStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  peakBslMv = 0;
  bslMessage = '';

  // Card 5: Visual LED Check
  ledAmberChecked = false;
  ledGreenChecked = false;
  ledPassed = false;
  ledStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';

  // Card 5: Host + DUT Verification (No Charger / Battery Sink)
  stage3InProgress = false;
  stage3Passed = false;
  stage3StatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  chargerDisconnected = false;
  dutNoChargerOrientation = '';
  stage3H2hLinkSpeed = '';
  stage3AdbConnected = false;
  stage3AdbDutSpeed = '';
  stage3EcUartOk = false;
  stage3GscUartOk = false;

  // Card 6: 180° DUT Cable Flip Polarity Verification (No Charger)
  stage2InProgress = false;
  stage2Passed = false;
  stage2StatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  dutOrientation = '';

  // Card 8: Host + DUT + Charger Verification (20V PD & Data Path)
  stage1InProgress = false;
  stage1Passed = false;
  stage1StatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' = 'NOT_RUN';
  stage1Orientation = '';
  h2hLinkSpeed = '';
  h2hSerialMatched = false;
  adbConnected = false;
  adbDutSpeed = '';
  apUartOk = false;
  ecUartOk = false;
  gscUartOk = false;
  apVersionStr = '';
  ecVersionStr = '';
  gscVersionStr = '';
  negotiatedVoltage = 0;
  negotiatedCurrent = 0;
  measuredVbusMv = 0;
  calculatedPowerW = 0;

  // Card 9: ADB Data Transfer Reliability Test
  adbTransferInProgress = false;
  adbTransferPassed = false;
  adbTransferStatusValue: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED' =
    'NOT_RUN';
  adbTransferMessage = '';
  adbTransferSizeMb = 0;
  adbTransferPushMbS = 0;
  adbTransferPullMbS = 0;
  adbTransferSeconds = 0;
  adbTransferDeadlineS = 40;
  adbTransferHostLinkMbps = 0;
  adbTransferDutLinkMbps = 0;

  // Card 10: Log Saving & Finalization
  savingLogs = false;
  logsSaved = false;
  logFiles: MauiLogFileInfo[] = [];
  logsDirectory = '';
  overallLogsVerdict = '';
  logsInspected = false;
  inspectingLogs = false;
  finalMesTrackingId = '';
  finalSummaryPath = '';

  @ViewChild('barcodeStatus') barcodeStatus?: TestPassFailButton;
  @ViewChild('usbCheckStatus') usbCheckStatus!: TestPassFailButton;
  @ViewChild('replugStatus') replugStatus!: TestPassFailButton;
  @ViewChild('resetStatus') resetStatus!: TestPassFailButton;
  @ViewChild('bslStatus') bslStatus!: TestPassFailButton;
  @ViewChild('ledStatus') ledStatus!: TestPassFailButton;
  @ViewChild('stage1Status') stage1Status!: TestPassFailButton;
  @ViewChild('stage2Status') stage2Status!: TestPassFailButton;
  @ViewChild('stage3Status') stage3Status!: TestPassFailButton;
  @ViewChild('adbTransferStatus') adbTransferStatus!: TestPassFailButton;
  @ViewChild('completeStatus') completeStatus!: TestPassFailButton;

  @ViewChild('usbCheckBtn', {read: ElementRef})
  usbCheckBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('replugBtn', {read: ElementRef})
  replugBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('captureResetBtn', {read: ElementRef})
  captureResetBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('readBslBtn', {read: ElementRef})
  readBslBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('confirmLedsBtn', {read: ElementRef})
  confirmLedsBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('stage1Btn', {read: ElementRef})
  stage1Btn?: ElementRef<HTMLButtonElement>;
  @ViewChild('stage2Btn', {read: ElementRef})
  stage2Btn?: ElementRef<HTMLButtonElement>;
  @ViewChild('stage3Btn', {read: ElementRef})
  stage3Btn?: ElementRef<HTMLButtonElement>;
  @ViewChild('adbTransferBtn', {read: ElementRef})
  adbTransferBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('saveLogsBtn', {read: ElementRef})
  saveLogsBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('barcodeInput', {read: ElementRef})
  barcodeInput?: ElementRef<HTMLInputElement>;

  get isFatpMode(): boolean {
    return this.mode === 'fatp_qt0';
  }

  ngOnInit(): void {
    this.pollDeviceDetection();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent): void {
    if (!this.isFatpMode || this.barcodeMatches) {
      return;
    }
    const currentTime = Date.now();
    if (currentTime - this.lastBarcodeKeyTime > 100) {
      this.barcodeBuffer = '';
    }
    this.lastBarcodeKeyTime = currentTime;

    if (event.key === 'Enter') {
      if (this.barcodeBuffer.trim().length > 3) {
        this.scannedBarcode = this.barcodeBuffer.trim();
        this.barcodeBuffer = '';
        this.verifyBarcode();
        event.preventDefault();
      }
    } else if (event.key.length === 1) {
      this.barcodeBuffer += event.key;
    }
  }

  pollDeviceDetection(): void {
    this.subs.add(
      timer(0, 1500)
        .pipe(
          switchMap(() => this.deviceMgmtService.readConnectedDeviceSerial()),
        )
        .subscribe({
          next: res => {
            this.deviceConnected = res.isConnected;
            if (res.isConnected && res.serialNumber) {
              this.serialNumber = res.serialNumber;
              this.lastTestedSerial = res.serialNumber;
            }
            if (res.devicePort) {
              this.devicePort = res.devicePort;
            }
            this.deviceProgrammed = !!res.ftdiIsProgrammed;
            this.ftdiPid = res.ftdiPid ? '0x' + res.ftdiPid.toString(16) : '';
            if (res.adbSerial) {
              this.adbSerial = res.adbSerial;
            }
            if (res.ftdiSerial) {
              this.ftdiSerial = res.ftdiSerial;
            }
            this.dualEndpointsMatch = res.dualEndpointsMatch;

            if (this.deviceConnected) {
              if (this.deviceProgrammed) {
                this.statusMessage = `Connected Maui Device: ${this.serialNumber || this.lastTestedSerial} (${this.devicePort})`;
              } else {
                this.statusMessage = `Unprogrammed Device Detected: ${this.serialNumber || 'Unknown'} (FTDI PID: ${this.ftdiPid}) — Step 1 provisioning required`;
              }
            } else {
              this.statusMessage =
                'No Maui Device Detected. Please connect Maui Host USB-C cable.';
            }
            this.cdr.detectChanges();
          },
          error: () => {
            this.statusMessage = 'Device detection error.';
            this.cdr.detectChanges();
          },
        }),
    );
  }

  refreshDeviceStatus(): void {
    this.deviceMgmtService.readConnectedDeviceSerial().subscribe(res => {
      this.deviceConnected = res.isConnected;
      this.serialNumber = res.serialNumber;
      this.devicePort = res.devicePort || '/dev/ttyUSB0';
      this.deviceProgrammed = !!res.ftdiIsProgrammed;
      this.ftdiPid = res.ftdiPid ? '0x' + res.ftdiPid.toString(16) : '';
      this.adbSerial = res.adbSerial;
      this.ftdiSerial = res.ftdiSerial;
      this.dualEndpointsMatch = res.dualEndpointsMatch;
      this.cdr.detectChanges();
    });
  }

  // Card 0: Barcode Verification (FATP QT0)
  verifyBarcode(): void {
    if (!this.scannedBarcode.trim()) {
      return;
    }
    this.barcodeCheckInProgress = true;
    this.barcodeCheckFailed = false;
    this.barcodeStatus?.showWorking();

    this.deviceMgmtService
      .verifyScannedLabel(
        this.serialNumber,
        this.scannedBarcode.trim(),
        this.adbSerial,
        this.ftdiSerial,
      )
      .subscribe({
        next: res => {
          this.barcodeCheckInProgress = false;
          this.barcodeMatches = res.matches;
          this.barcodeMessage = res.message;
          if (res.matches) {
            this.barcodeStatusValue = 'PASSED';
            this.barcodeStatus?.showPassed();
            autoAdvanceToCard('func-card-1', this.usbCheckBtn);
          } else {
            this.barcodeCheckFailed = true;
            this.barcodeStatusValue = 'FAILED';
            this.barcodeStatus?.showFailed();
            this.dialogService.openFailure(
              'Barcode Serial Mismatch',
              res.message,
              () => this.verifyBarcode(),
              () => {
                this.barcodeMatches = true;
                this.barcodeStatusValue = 'BYPASSED';
                this.barcodeMessage =
                  'Barcode verification bypassed by operator.';
                this.barcodeStatus?.showBypassed();
                autoAdvanceToCard('func-card-1', this.usbCheckBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.barcodeCheckInProgress = false;
          this.barcodeCheckFailed = true;
          this.barcodeStatusValue = 'FAILED';
          this.barcodeStatus?.showFailed();
          this.dialogService.openFailure(
            'Barcode Verification Error',
            err,
            () => this.verifyBarcode(),
            () => {
              this.barcodeMatches = true;
              this.barcodeStatusValue = 'BYPASSED';
              this.barcodeStatus?.showBypassed();
              autoAdvanceToCard('func-card-1', this.usbCheckBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassBarcode(): void {
    this.barcodeMatches = true;
    this.barcodeStatusValue = 'BYPASSED';
    this.barcodeMessage = 'Barcode verification bypassed by operator.';
    this.barcodeStatus?.showBypassed();
    autoAdvanceToCard('func-card-1', this.usbCheckBtn);
    this.cdr.detectChanges();
  }

  // Card 1: Host USB & Console Check
  runUsbCheck(): void {
    this.usbCheckInProgress = true;
    this.usbCheckStatus.showWorking();
    this.cdr.detectChanges();

    timer(this.stabilizationDelayMs)
      .pipe(
        switchMap(() =>
          this.mauiService.runHostOnlyTests(this.serialNumber, this.devicePort),
        ),
      )
      .subscribe({
        next: res => {
          this.usbCheckInProgress = false;
          this.usbCheckPassed = res.allPassed;
          this.usbSummary = res.summary || '';
          this.mcuVersionStr = res.mcuVersionStr || '';
          this.pdcAppConfigStr = res.pdcAppconfigVer || '';
          this.card1Orientation = res.hostOrientation || '';
          this.hostOrientation = res.hostOrientation || '';
          this.card1Hwrev =
            res.detectedHwrev !== undefined ? res.detectedHwrev : null;
          this.card1HwrevOk = res.hwrevOk;
          this.card1TempC =
            res.temperatureC !== undefined ? res.temperatureC : null;
          this.card1TempOk = res.tempOk;
          this.card1GpiosOk = res.gpiosOk;
          this.card1GpioDetails = res.gpioDetails || '';
          this.card1VoltagesOk = res.voltagesOk;
          this.card1Pp5000Mv = res.pp5000Mv || 0;
          this.card1HostVbusMv = res.hostVbusMv || 0;
          this.card1ChgVbusMv = res.chgVbusMv || 0;
          this.card1VoltageDetails = res.voltageDetails || '';

          if (res.allPassed) {
            this.usbStatusValue = 'PASSED';
            this.usbCheckStatus.showPassed();
            autoAdvanceToCard('func-card-2', this.readBslBtn);
          } else {
            this.usbStatusValue = 'FAILED';
            this.usbCheckStatus.showFailed();
            this.dialogService.openFailure(
              'Host USB & Console Check Failed',
              res.summary || 'Host USB or PDC check failed.',
              () => this.runUsbCheck(),
              () => {
                this.usbCheckPassed = true;
                this.usbStatusValue = 'BYPASSED';
                this.usbCheckStatus.showBypassed();
                autoAdvanceToCard('func-card-2', this.readBslBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.usbCheckInProgress = false;
          this.usbStatusValue = 'FAILED';
          this.usbCheckStatus.showFailed();
          this.dialogService.openFailure(
            'Host USB & Console Check Error',
            err,
            () => this.runUsbCheck(),
            () => {
              this.usbCheckPassed = true;
              this.usbStatusValue = 'BYPASSED';
              this.usbCheckStatus.showBypassed();
              autoAdvanceToCard('func-card-2', this.readBslBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassUsbCheck(): void {
    this.usbCheckPassed = true;
    this.usbStatusValue = 'BYPASSED';
    this.usbCheckStatus.showBypassed();
    autoAdvanceToCard('func-card-2', this.readBslBtn);
    this.cdr.detectChanges();
  }

  // Card 4: Host Cable 180° Flip Test (No Charger)
  runHostReplug(): void {
    this.replugInProgress = true;
    this.replugStatus.showWorking();
    this.cdr.detectChanges();

    timer(this.stabilizationDelayMs)
      .pipe(
        switchMap(() =>
          this.mauiService.testHostReplug(
            this.serialNumber,
            this.devicePort,
            this.card1Orientation,
          ),
        ),
      )
      .subscribe({
        next: res => {
          this.replugInProgress = false;
          this.replugPassed = res.allPassed;
          this.replugMessage = res.message || '';
          this.card2Orientation = res.hostOrientation || '';
          this.card2Hwrev =
            res.detectedHwrev !== undefined ? res.detectedHwrev : null;
          this.card2HwrevOk = res.hwrevOk;
          this.card2TempC =
            res.temperatureC !== undefined ? res.temperatureC : null;
          this.card2TempOk = res.tempOk;
          this.card2GpiosOk = res.gpiosOk;
          this.card2GpioDetails = res.gpioDetails || '';
          this.card2VoltagesOk = res.voltagesOk;
          this.card2Pp5000Mv = res.pp5000Mv || 0;
          this.card2HostVbusMv = res.hostVbusMv || 0;
          this.card2ChgVbusMv = res.chgVbusMv || 0;
          this.card2VoltageDetails = res.voltageDetails || '';

          if (res.allPassed) {
            this.replugStatusValue = 'PASSED';
            this.replugStatus.showPassed();
            autoAdvanceToCard('func-card-5', this.stage3Btn);
          } else {
            this.replugStatusValue = 'FAILED';
            this.replugStatus.showFailed();
            this.dialogService.openFailure(
              'Host Cable 180° Flip Test Failed',
              res.message || 'Host cable flip verification failed.',
              () => this.runHostReplug(),
              () => {
                this.replugPassed = true;
                this.replugStatusValue = 'BYPASSED';
                this.replugStatus.showBypassed();
                autoAdvanceToCard('func-card-5', this.stage3Btn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.replugInProgress = false;
          this.replugStatusValue = 'FAILED';
          this.replugStatus.showFailed();
          this.dialogService.openFailure(
            'Host Re-plug Test Error',
            err,
            () => this.runHostReplug(),
            () => {
              this.replugPassed = true;
              this.replugStatusValue = 'BYPASSED';
              this.replugStatus.showBypassed();
              autoAdvanceToCard('func-card-5', this.stage3Btn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassReplug(): void {
    this.replugPassed = true;
    this.replugStatusValue = 'BYPASSED';
    this.replugStatus.showBypassed();
    autoAdvanceToCard('func-card-5', this.stage3Btn);
    this.cdr.detectChanges();
  }

  // Card 3: RESET Button Test
  captureResetBaseline(): void {
    this.resetBaselineInProgress = true;
    this.resetStatus.showWorking();
    this.cdr.detectChanges();

    this.mauiService
      .testResetButton(
        this.serialNumber,
        this.devicePort,
        'check_initial_uptime',
      )
      .subscribe({
        next: res => {
          this.resetBaselineInProgress = false;
          this.resetBaselineCaptured = res.uptimeSufficient;
          this.initialUptimeMs = parseInt(res.currentUptimeMs, 10) || 0;
          this.resetMessage = res.message || '';

          if (res.uptimeSufficient) {
            this.resetStatus.showPassed();
          } else {
            this.resetStatus.showFailed();
            this.dialogService.openFailure(
              'Reset Baseline Capture Failed',
              res.message || 'Initial uptime was not sufficient.',
              () => this.captureResetBaseline(),
              () => {
                this.resetBaselineCaptured = true;
                this.initialUptimeMs = 15000;
                this.resetStatus.showBypassed();
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.resetBaselineInProgress = false;
          this.resetStatus.showFailed();
          this.dialogService.openFailure(
            'Reset Baseline Error',
            err,
            () => this.captureResetBaseline(),
            () => {
              this.resetBaselineCaptured = true;
              this.initialUptimeMs = 15000;
              this.resetStatus.showBypassed();
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  verifyResetReboot(): void {
    this.resetVerifyInProgress = true;
    this.resetStatus.showWorking();
    this.cdr.detectChanges();

    this.mauiService
      .testResetButton(
        this.serialNumber,
        this.devicePort,
        'verify_reboot',
        this.initialUptimeMs || 10000,
      )
      .subscribe({
        next: res => {
          this.resetVerifyInProgress = false;
          this.resetPassed = res.resetVerified;
          this.resetMessage = res.message || '';

          if (res.resetVerified) {
            this.resetStatusValue = 'PASSED';
            this.resetStatus.showPassed();
            autoAdvanceToCard('func-card-4', this.replugBtn);
          } else {
            this.resetStatusValue = 'FAILED';
            this.resetStatus.showFailed();
            this.dialogService.openFailure(
              'Reset Button Test Failed',
              res.message ||
                'Reboot was not detected after RESET button press.',
              () => this.verifyResetReboot(),
              () => {
                this.resetPassed = true;
                this.resetStatusValue = 'BYPASSED';
                this.resetStatus.showBypassed();
                autoAdvanceToCard('func-card-4', this.replugBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.resetVerifyInProgress = false;
          this.resetStatusValue = 'FAILED';
          this.resetStatus.showFailed();
          this.dialogService.openFailure(
            'Reset Button Test Error',
            err,
            () => this.verifyResetReboot(),
            () => {
              this.resetPassed = true;
              this.resetStatusValue = 'BYPASSED';
              this.resetStatus.showBypassed();
              autoAdvanceToCard('func-card-4', this.replugBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassReset(): void {
    this.resetPassed = true;
    this.resetStatusValue = 'BYPASSED';
    this.resetStatus.showBypassed();
    autoAdvanceToCard('func-card-4', this.replugBtn);
    this.cdr.detectChanges();
  }

  // Card 2: BSL Button Test
  readBslButton(): void {
    this.bslAdcInProgress = true;
    this.bslStatus.showWorking();
    this.cdr.detectChanges();

    this.mauiService
      .testBslButton(this.serialNumber, this.devicePort)
      .subscribe({
        next: res => {
          this.bslAdcInProgress = false;
          this.peakBslMv = res.peakBslMv;
          this.bslPassed = res.success;
          this.bslMessage = res.message || '';

          if (res.success) {
            this.bslStatusValue = 'PASSED';
            this.bslStatus.showPassed();
            autoAdvanceToCard('func-card-3', this.captureResetBtn);
          } else {
            this.bslStatusValue = 'FAILED';
            this.bslStatus.showFailed();
            this.dialogService.openFailure(
              'BSL Button Test Failed',
              res.message || 'BSL ADC voltage did not rise above threshold.',
              () => this.readBslButton(),
              () => {
                this.bslPassed = true;
                this.bslStatusValue = 'BYPASSED';
                this.bslStatus.showBypassed();
                autoAdvanceToCard('func-card-3', this.captureResetBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.bslAdcInProgress = false;
          this.bslStatusValue = 'FAILED';
          this.bslStatus.showFailed();
          this.dialogService.openFailure(
            'BSL Button Test Error',
            err,
            () => this.readBslButton(),
            () => {
              this.bslPassed = true;
              this.bslStatusValue = 'BYPASSED';
              this.bslStatus.showBypassed();
              autoAdvanceToCard('func-card-3', this.captureResetBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassBsl(): void {
    this.bslPassed = true;
    this.bslStatusValue = 'BYPASSED';
    this.bslStatus.showBypassed();
    autoAdvanceToCard('func-card-3', this.captureResetBtn);
    this.cdr.detectChanges();
  }

  // Card 7: Visual LED Check (Charger + DUT connected -> Amber BLINKING on 0.81-7fd0d8d)
  confirmLeds(): void {
    if (this.ledAmberChecked && this.ledGreenChecked) {
      this.ledPassed = true;
      this.ledStatusValue = 'PASSED';
      this.ledStatus.showPassed();
      autoAdvanceToCard('func-card-8', this.stage1Btn);
    } else {
      this.ledPassed = false;
      this.ledStatusValue = 'FAILED';
      this.ledStatus.showFailed();
      this.dialogService.openFailure(
        'LED Verification Incomplete',
        'Please plug the PD charger (with Host + DUT connected) and visually confirm Amber LED is BLINKING and Green LED is BLINKING at 1 Hz.',
        () => {},
        () => {
          this.ledAmberChecked = true;
          this.ledGreenChecked = true;
          this.ledPassed = true;
          this.ledStatusValue = 'BYPASSED';
          this.ledStatus.showBypassed();
          autoAdvanceToCard('func-card-8', this.stage1Btn);
          this.cdr.detectChanges();
        },
      );
    }
    this.cdr.detectChanges();
  }

  bypassLeds(): void {
    this.ledAmberChecked = true;
    this.ledGreenChecked = true;
    this.ledPassed = true;
    this.ledStatusValue = 'BYPASSED';
    this.ledStatus.showBypassed();
    autoAdvanceToCard('func-card-8', this.stage1Btn);
    this.cdr.detectChanges();
  }

  // Card 8: Host + DUT + Charger Verification (20V PD & Data Path)
  runStage1(): void {
    this.stage1InProgress = true;
    this.stage1Status.showWorking();
    this.cdr.detectChanges();

    timer(this.stabilizationDelayMs)
      .pipe(
        switchMap(() =>
          this.mauiService.runHostDutTests(
            this.serialNumber,
            this.serialNumber,
            'stage1_with_charger',
          ),
        ),
      )
      .subscribe({
        next: res => {
          this.stage1InProgress = false;
          this.stage1Passed = res.allPassed;
          this.stage1Orientation = res.dutOrientation || '';
          this.h2hLinkSpeed = res.h2hSpeed5gbps
            ? '5 Gbps (SuperSpeed)'
            : 'Non-SuperSpeed';
          this.h2hSerialMatched = res.h2hSerialMatched;
          this.adbConnected = res.adbConnected;
          this.adbDutSpeed = res.adbDutSpeed || '';
          this.apUartOk = res.apUartOk;
          this.ecUartOk = res.ecUartOk;
          this.gscUartOk = res.gscUartOk;
          this.apVersionStr = res.apVersionStr || '';
          this.ecVersionStr = res.ecVersionStr || '';
          this.gscVersionStr = res.gscVersionStr || '';
          this.negotiatedVoltage = res.negotiatedVoltageV || 0;
          this.negotiatedCurrent = res.negotiatedCurrentA || 0;
          this.measuredVbusMv = res.measuredVbusMv || 0;
          this.calculatedPowerW =
            res.calculatedPowerW ||
            Math.round(
              (res.negotiatedVoltageV || 0) * (res.negotiatedCurrentA || 0),
            );

          if (res.allPassed) {
            this.stage1StatusValue = 'PASSED';
            this.stage1Status.showPassed();
            autoAdvanceToCard('func-card-adb', this.adbTransferBtn);
          } else {
            this.stage1StatusValue = 'FAILED';
            this.stage1Status.showFailed();
            this.dialogService.openFailure(
              'Host + DUT + Charger Test Failed',
              res.summary || 'Host+DUT verification failed.',
              () => this.runStage1(),
              () => {
                this.stage1Passed = true;
                this.stage1StatusValue = 'BYPASSED';
                this.stage1Status.showBypassed();
                autoAdvanceToCard('func-card-adb', this.adbTransferBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.stage1InProgress = false;
          this.stage1StatusValue = 'FAILED';
          this.stage1Status.showFailed();
          this.dialogService.openFailure(
            'Host + DUT Test Error',
            err,
            () => this.runStage1(),
            () => {
              this.stage1Passed = true;
              this.stage1StatusValue = 'BYPASSED';
              this.stage1Status.showBypassed();
              autoAdvanceToCard('func-card-adb', this.adbTransferBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassStage1(): void {
    this.stage1Passed = true;
    this.stage1StatusValue = 'BYPASSED';
    this.stage1Status.showBypassed();
    autoAdvanceToCard('func-card-adb', this.adbTransferBtn);
    this.cdr.detectChanges();
  }

  // Card 9: ADB Data Transfer Reliability Test
  runAdbTransfer(): void {
    this.adbTransferInProgress = true;
    this.adbTransferStatus.showWorking();
    this.cdr.detectChanges();

    this.mauiService
      .runAdbTransferTest(this.serialNumber, this.adbSerial, 0)
      .subscribe({
        next: res => {
          this.adbTransferInProgress = false;
          this.adbTransferPassed = res.success;
          this.adbTransferMessage = res.message || '';
          const totalBytes = Number(res.fileSizeBytes || 0);
          this.adbTransferSizeMb =
            totalBytes > 0 ? Math.round(totalBytes / (1024 * 1024)) : 0;
          this.adbTransferPushMbS = res.pushMbPerS || 0;
          this.adbTransferPullMbS = res.pullMbPerS || 0;
          this.adbTransferSeconds = res.transferSeconds || 0;
          this.adbTransferDeadlineS = res.deadlineSeconds || 40;
          this.adbTransferHostLinkMbps = res.hostLinkMbps || 0;
          this.adbTransferDutLinkMbps = res.dutLinkMbps || 0;

          if (res.success) {
            this.adbTransferStatusValue = 'PASSED';
            this.adbTransferStatus.showPassed();
            this.inspectLogs();
            autoAdvanceToCard('func-card-10', this.saveLogsBtn);
          } else {
            this.adbTransferStatusValue = 'FAILED';
            this.adbTransferStatus.showFailed();
            this.dialogService.openFailure(
              'ADB Transfer Reliability Test Failed',
              res.message || 'ADB transfer reliability verification failed.',
              () => this.runAdbTransfer(),
              () => {
                this.adbTransferPassed = true;
                this.adbTransferStatusValue = 'BYPASSED';
                this.adbTransferStatus.showBypassed();
                this.inspectLogs();
                autoAdvanceToCard('func-card-10', this.saveLogsBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.adbTransferInProgress = false;
          this.adbTransferStatusValue = 'FAILED';
          this.adbTransferStatus.showFailed();
          this.dialogService.openFailure(
            'ADB Transfer Test Error',
            err,
            () => this.runAdbTransfer(),
            () => {
              this.adbTransferPassed = true;
              this.adbTransferStatusValue = 'BYPASSED';
              this.adbTransferStatus.showBypassed();
              this.inspectLogs();
              autoAdvanceToCard('func-card-10', this.saveLogsBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassAdbTransfer(): void {
    this.adbTransferPassed = true;
    this.adbTransferStatusValue = 'BYPASSED';
    this.adbTransferStatus.showBypassed();
    this.inspectLogs();
    autoAdvanceToCard('func-card-10', this.saveLogsBtn);
    this.cdr.detectChanges();
  }

  // Card 6: 180° SBU Cable Flip Test (No Charger)
  runStage2(): void {
    this.stage2InProgress = true;
    this.stage2Status.showWorking();
    this.cdr.detectChanges();

    timer(this.stabilizationDelayMs)
      .pipe(
        switchMap(() =>
          this.mauiService.runHostDutTests(
            this.serialNumber,
            this.serialNumber,
            'stage2_sbu_flip_no_charger',
            this.dutNoChargerOrientation,
          ),
        ),
      )
      .subscribe({
        next: res => {
          this.stage2InProgress = false;
          this.stage2Passed = res.allPassed;
          this.dutOrientation = res.dutOrientation || '';

          if (res.allPassed) {
            this.stage2StatusValue = 'PASSED';
            this.stage2Status.showPassed();
            autoAdvanceToCard('func-card-7', this.confirmLedsBtn);
          } else {
            this.stage2StatusValue = 'FAILED';
            this.stage2Status.showFailed();
            this.dialogService.openFailure(
              '180° SBU Cable Flip Test Failed',
              res.summary || 'SBU flip polarity verification failed.',
              () => this.runStage2(),
              () => {
                this.stage2Passed = true;
                this.stage2StatusValue = 'BYPASSED';
                this.stage2Status.showBypassed();
                autoAdvanceToCard('func-card-7', this.confirmLedsBtn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.stage2InProgress = false;
          this.stage2StatusValue = 'FAILED';
          this.stage2Status.showFailed();
          this.dialogService.openFailure(
            '180° Flip Test Error',
            err,
            () => this.runStage2(),
            () => {
              this.stage2Passed = true;
              this.stage2StatusValue = 'BYPASSED';
              this.stage2Status.showBypassed();
              autoAdvanceToCard('func-card-7', this.confirmLedsBtn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassStage2(): void {
    this.stage2Passed = true;
    this.stage2StatusValue = 'BYPASSED';
    this.stage2Status.showBypassed();
    autoAdvanceToCard('func-card-7', this.confirmLedsBtn);
    this.cdr.detectChanges();
  }

  // Card 5: Host + DUT Verification (No Charger / Battery Sink)
  runStage3(): void {
    this.stage3InProgress = true;
    this.stage3Status.showWorking();
    this.cdr.detectChanges();

    timer(this.stabilizationDelayMs)
      .pipe(
        switchMap(() =>
          this.mauiService.runHostDutTests(
            this.serialNumber,
            this.serialNumber,
            'stage3_no_charger',
          ),
        ),
      )
      .subscribe({
        next: res => {
          this.stage3InProgress = false;
          this.stage3Passed = res.allPassed;
          this.chargerDisconnected = res.chargerDisconnectedOk;
          this.dutNoChargerOrientation = res.dutOrientation || '';
          this.stage3H2hLinkSpeed = res.h2hSpeed5gbps
            ? '5 Gbps (SuperSpeed)'
            : 'Non-SuperSpeed';
          this.stage3AdbConnected = res.adbConnected;
          this.stage3AdbDutSpeed = res.adbDutSpeed || '';
          this.stage3EcUartOk = res.ecUartOk;
          this.stage3GscUartOk = res.gscUartOk;

          if (res.allPassed) {
            this.stage3StatusValue = 'PASSED';
            this.stage3Status.showPassed();
            autoAdvanceToCard('func-card-6', this.stage2Btn);
          } else {
            this.stage3StatusValue = 'FAILED';
            this.stage3Status.showFailed();
            this.dialogService.openFailure(
              'Host + DUT (No Charger) Test Failed',
              res.summary || 'Host+DUT no-charger verification failed.',
              () => this.runStage3(),
              () => {
                this.stage3Passed = true;
                this.stage3StatusValue = 'BYPASSED';
                this.stage3Status.showBypassed();
                autoAdvanceToCard('func-card-6', this.stage2Btn);
                this.cdr.detectChanges();
              },
            );
          }
          this.cdr.detectChanges();
        },
        error: err => {
          this.stage3InProgress = false;
          this.stage3StatusValue = 'FAILED';
          this.stage3Status.showFailed();
          this.dialogService.openFailure(
            'Host + DUT (No Charger) Error',
            err,
            () => this.runStage3(),
            () => {
              this.stage3Passed = true;
              this.stage3StatusValue = 'BYPASSED';
              this.stage3Status.showBypassed();
              autoAdvanceToCard('func-card-6', this.stage2Btn);
              this.cdr.detectChanges();
            },
          );
          this.cdr.detectChanges();
        },
      });
  }

  bypassStage3(): void {
    this.stage3Passed = true;
    this.stage3StatusValue = 'BYPASSED';
    this.stage3Status.showBypassed();
    autoAdvanceToCard('func-card-6', this.stage2Btn);
    this.cdr.detectChanges();
  }

  inspectLogs(): void {
    const targetSerial = this.serialNumber || 'UNKNOWN';
    this.inspectingLogs = true;
    this.deviceMgmtService.getDeviceLogsStatus(targetSerial).subscribe({
      next: res => {
        this.inspectingLogs = false;
        this.logsInspected = true;
        this.logFiles = res.logs || [];
        this.logsDirectory = res.directoryPath || '';
        this.overallLogsVerdict = res.overallVerdict || '';
        this.cdr.detectChanges();
      },
      error: () => {
        this.inspectingLogs = false;
        this.logsInspected = true;
        this.cdr.detectChanges();
      },
    });
  }

  private aggregateStageStatus(
    statuses: Array<'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED'>,
  ): string {
    if (statuses.includes('FAILED')) {
      return 'FAILED';
    }
    if (statuses.includes('BYPASSED')) {
      return 'BYPASSED';
    }
    if (statuses.every(s => s === 'PASSED')) {
      return 'PASSED';
    }
    return 'NOT_RUN';
  }

  private handleSaveLogsFailure(err: unknown): void {
    this.savingLogs = false;
    this.completeStatus.showFailed();
    this.cdr.detectChanges();
    this.dialogService.openFailure('Log Archival Failed', err, () =>
      this.saveLogs(),
    );
  }

  // Card 10: Save Logs & Export
  saveLogs(): void {
    if (this.deviceConnected) {
      this.dialogService.openFailure(
        'Unit Still Connected',
        'Please disconnect the Maui unit from the host USB port before saving logs and finalizing the report.',
        () => this.saveLogs(),
      );
      return;
    }

    this.savingLogs = true;
    this.completeStatus.showWorking();

    const targetSerial =
      this.lastTestedSerial || this.serialNumber || 'UNKNOWN';
    const phaseTag = this.isFatpMode ? 'FATP_QT0' : 'SMT_FUNCTIONAL';
    const cardStatuses: Array<'NOT_RUN' | 'PASSED' | 'FAILED' | 'BYPASSED'> = [
      ...(this.isFatpMode ? [this.barcodeStatusValue] : []),
      this.usbStatusValue,
      this.replugStatusValue,
      this.resetStatusValue,
      this.bslStatusValue,
      this.ledStatusValue,
      this.stage1StatusValue,
      this.stage2StatusValue,
      this.stage3StatusValue,
      this.adbTransferStatusValue,
    ];
    const allPassed = cardStatuses.every(s => s === 'PASSED');
    const anyFailed = cardStatuses.some(s => s === 'FAILED' || s === 'NOT_RUN');
    const anyBypassed = cardStatuses.some(s => s === 'BYPASSED');
    const overallResult = anyFailed
      ? 'FAIL'
      : anyBypassed
        ? 'PASS_WITH_BYPASS'
        : 'PASS';

    const hostOnlyStatus = this.aggregateStageStatus([
      this.usbStatusValue,
      this.replugStatusValue,
      this.resetStatusValue,
      this.bslStatusValue,
    ]);
    const hostDutStatus = this.aggregateStageStatus([
      this.stage1StatusValue,
      this.stage2StatusValue,
      this.stage3StatusValue,
    ]);
    const stageStatuses: {[key: string]: string} = {
      host_only_verification: hostOnlyStatus,
      visual_leds: this.ledStatusValue,
      host_dut_verification: hostDutStatus,
      adb_transfer_test: this.adbTransferStatusValue,
    };
    if (this.isFatpMode) {
      stageStatuses['label_verified'] = this.barcodeStatusValue;
    }

    const summaryContent =
      `=== Maui ${phaseTag} Verification Summary ===\n` +
      `Date: ${new Date().toISOString()}\n` +
      `Serial: ${targetSerial}\n` +
      `Mode: ${this.mode}\n` +
      (this.isFatpMode
        ? `Outer Barcode Scanned: ${this.scannedBarcode} (${this.barcodeStatusValue})\n`
        : '') +
      `Card 1 (Host USB & Console, No Charger): ${this.usbStatusValue}\n` +
      `  MCU FW: ${this.mcuVersionStr}, PDC AppConfig: ${this.pdcAppConfigStr}\n` +
      `  HW Revision: ${this.card1Hwrev ?? 'N/A'} (${this.card1HwrevOk ? 'PASS' : 'FAIL'}), Temp: ${this.card1TempC?.toFixed(1) ?? 'N/A'}°C (${this.card1TempOk ? 'PASS' : 'FAIL'})\n` +
      `  GPIO Verification: ${this.card1GpiosOk ? 'PASS' : 'FAIL (' + this.card1GpioDetails + ')'}\n` +
      `  Voltage Verification: ${this.card1VoltagesOk ? 'PASS' : 'FAIL (' + this.card1VoltageDetails + ')'}\n` +
      `Card 2 (BSL Button ADC): ${this.bslStatusValue} (Peak BSL: ${this.peakBslMv} mV)\n` +
      `Card 3 (RESET Button): ${this.resetStatusValue}\n` +
      `Card 4 (Host 180° Flip, No Charger): ${this.replugStatusValue} (${this.card1Orientation} -> ${this.card2Orientation})\n` +
      `  HW Revision: ${this.card2Hwrev ?? 'N/A'} (${this.card2HwrevOk ? 'PASS' : 'FAIL'}), Temp: ${this.card2TempC?.toFixed(1) ?? 'N/A'}°C (${this.card2TempOk ? 'PASS' : 'FAIL'})\n` +
      `  GPIO Verification: ${this.card2GpiosOk ? 'PASS' : 'FAIL (' + this.card2GpioDetails + ')'}\n` +
      `  Voltage Verification: ${this.card2VoltagesOk ? 'PASS' : 'FAIL (' + this.card2VoltageDetails + ')'}\n` +
      `Card 5 (Host+DUT No Charger): ${this.stage3StatusValue} (Disconnected=${this.chargerDisconnected}, DUT Orientation=${this.dutNoChargerOrientation})\n` +
      `Card 6 (180° DUT SBU Flip, No Charger): ${this.stage2StatusValue} (${this.dutNoChargerOrientation} -> ${this.dutOrientation})\n` +
      `Card 7 (Visual LEDs, Charger + DUT): ${this.ledStatusValue} (Amber_Blinking=${this.ledAmberChecked}, Green_1Hz=${this.ledGreenChecked})\n` +
      `Card 8 (Host+DUT+Charger 20V PD): ${this.stage1StatusValue} (H2H=${this.h2hLinkSpeed}, PD=${this.negotiatedVoltage}V/${this.calculatedPowerW}W, CCD EC/GSC=${this.ecUartOk && this.gscUartOk})\n` +
      `Card 9 (ADB Transfer Reliability): ${this.adbTransferStatusValue} (Total=${this.adbTransferSizeMb} MiB, Push=${this.adbTransferPushMbS.toFixed(1)} MB/s, Pull=${this.adbTransferPullMbS.toFixed(1)} MB/s, Time=${this.adbTransferSeconds.toFixed(1)}s/${this.adbTransferDeadlineS}s)\n` +
      `OVERALL RESULT: ${overallResult}\n`;

    const logFileName = this.isFatpMode
      ? 'fatp_qt0_summary'
      : 'smt_functional_summary';

    this.deviceMgmtService
      .saveCardLog(targetSerial, logFileName, summaryContent)
      .subscribe({
        next: saveRes => {
          if (saveRes && saveRes.success === false) {
            this.handleSaveLogsFailure(
              saveRes.message || 'Saving summary log failed.',
            );
            return;
          }
          this.deviceMgmtService
            .submitFinalManufacturingResults(
              targetSerial,
              'OP_FACTORY',
              this.isFatpMode ? 'STATION_FATP_QT0' : 'STATION_SMT_FUNCTIONAL',
              true,
              true,
              true,
              hostOnlyStatus === 'PASSED',
              hostDutStatus === 'PASSED',
              this.isFatpMode ? this.barcodeStatusValue === 'PASSED' : false,
              stageStatuses,
              this.adbSerial,
              this.ftdiSerial,
              this.isFatpMode ? this.scannedBarcode : '',
            )
            .subscribe({
              next: res => {
                if (res && res.success === false) {
                  this.handleSaveLogsFailure(
                    res.message || 'Submitting final results failed.',
                  );
                  return;
                }
                this.savingLogs = false;
                this.logsSaved = true;
                this.finalMesTrackingId = res.mesTrackingId || '';
                this.finalSummaryPath = res.summaryFilePath || '';
                if (allPassed) {
                  this.completeStatus.showPassed();
                } else if (overallResult === 'PASS_WITH_BYPASS') {
                  this.completeStatus.showBypassed();
                } else {
                  this.completeStatus.showFailed();
                }
                this.cdr.detectChanges();
                // Auto refresh after 2.5s for next unit
                this.subs.add(
                  timer(2500).subscribe(() => {
                    this.reloadPage();
                  }),
                );
              },
              error: err => {
                this.handleSaveLogsFailure(err);
              },
            });
        },
        error: err => {
          this.handleSaveLogsFailure(err);
        },
      });
  }

  protected reloadPage(): void {
    window.location.reload();
  }

  formatLogSize(sizeBytes?: string | number): string {
    if (!sizeBytes) {
      return '';
    }
    const bytes = Number(sizeBytes);
    if (isNaN(bytes) || bytes <= 0) {
      return '';
    }
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
}
