// Copyright 2026 The ChromiumOS Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import {
  ComponentFixture,
  TestBed,
  discardPeriodicTasks,
  fakeAsync,
  tick,
} from '@angular/core/testing';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {provideRouter} from '@angular/router';
import {of, throwError} from 'rxjs';
import {MauiFunctionalSuiteComponent} from './maui-functional-suite';
import {MauiStation2Service} from '../../services/maui-station2.service';
import {MauiDeviceMgmtService} from '../../services/maui-device-mgmt.service';
import {MauiDialogService} from '../maui-dialog.service';

describe('MauiFunctionalSuiteComponent', () => {
  let component: MauiFunctionalSuiteComponent;
  let fixture: ComponentFixture<MauiFunctionalSuiteComponent>;

  const mockMauiService = {
    runHostOnlyTests: jasmine.createSpy().and.returnValue(
      of({
        allPassed: true,
        message: 'Host tests OK',
        mcuVersion: 'v1.0.0',
        pdcAppConfigVersion: '00000318',
        hostOrientation: 'CC1 (895mV / 58mV)',
        detectedHwrev: 2,
        hwrevOk: true,
        temperatureC: 35.5,
        tempOk: true,
        gpiosOk: true,
        gpioDetails: '21/21 Verified',
        voltagesOk: true,
        pp5000Mv: 5020,
        hostVbusMv: 5010,
        chgVbusMv: 19800,
        voltageDetails: 'Voltages within range',
      }),
    ),
    testHostReplug: jasmine.createSpy().and.returnValue(
      of({
        allPassed: true,
        message: 'Replug OK',
        hostOrientation: 'CC2 (60mV / 890mV)',
        detectedHwrev: 2,
        hwrevOk: true,
        temperatureC: 36.0,
        tempOk: true,
        gpiosOk: true,
        gpioDetails: '21/21 Verified',
        voltagesOk: true,
        pp5000Mv: 5020,
        hostVbusMv: 5010,
        chgVbusMv: 19800,
        voltageDetails: 'Voltages within range',
      }),
    ),
    captureResetBaseline: jasmine.createSpy().and.returnValue(
      of({
        success: true,
        initialUptimeMs: 12000,
        message: 'Baseline captured',
      }),
    ),
    testResetButton: jasmine.createSpy().and.returnValue(
      of({
        rebootOccurred: true,
        currentUptimeMs: 500,
        message: 'Reboot verified',
      }),
    ),
    readAdcBslStatus: jasmine.createSpy().and.returnValue(
      of({
        buttonPressed: true,
        bslMv: 3200,
        message: 'BSL button pressed',
      }),
    ),
    runHostDutTests: jasmine.createSpy().and.returnValue(
      of({
        allPassed: true,
        message: 'Host+DUT OK',
        dutOrientation: 'SBU1 (Normal)',
        h2hLinkSpeed: '5Gbps SuperSpeed',
        h2hSerialMatched: true,
        adbConnected: true,
        adbDutSpeed: '5Gbps',
        apUartOk: true,
        ecUartOk: true,
        gscUartOk: true,
        apVersionStr: 'v1',
        ecVersionStr: 'v1',
        gscVersionStr: 'v1',
        negotiatedVoltage: 20,
        negotiatedCurrent: 5,
        measuredVbusMv: 19800,
        calculatedPowerW: 100,
      }),
    ),
    test180Flip: jasmine.createSpy().and.returnValue(
      of({
        allPassed: true,
        message: 'Flip OK',
        dutOrientation: 'SBU2 (Flipped)',
      }),
    ),
    testChargerDisconnect: jasmine.createSpy().and.returnValue(
      of({
        allPassed: true,
        chargerDisconnected: true,
        message: 'Charger disconnected',
      }),
    ),
    writeDeviceLog: jasmine.createSpy().and.returnValue(
      of({
        success: true,
        message: 'Log written',
      }),
    ),
    runAdbTransferTest: jasmine.createSpy().and.returnValue(
      of({
        success: true,
        message: 'ADB transfer OK: 200 + 205 MiB in 12.0 s',
        adbSerial: 'MAUI-TEST-001',
        fileSizeBytes: String(405 * 1024 * 1024),
        pushSeconds: 5.5,
        pullSeconds: 6.0,
        pushMbPerS: 77.2,
        pullMbPerS: 70.8,
        hostSha1: 'a',
        dutSha1: 'a',
        pulledSha1: 'a',
        totalSeconds: 13.0,
        log: 'ok',
        transferSeconds: 12.0,
        deadlineSeconds: 40,
        hostLinkMbps: 5000,
        dutLinkMbps: 5000,
      }),
    ),
  };

  const mockDeviceMgmtService = {
    readConnectedDeviceSerial: jasmine.createSpy().and.returnValue(
      of({
        isConnected: true,
        serialNumber: 'MAUI-TEST-001',
        devicePort: '/dev/ttyUSB0',
        ftdiPid: 0x6002,
        adbSerial: 'MAUI-TEST-001',
        ftdiSerial: 'MAUI-TEST-001',
        dualEndpointsMatch: true,
        ftdiIsProgrammed: true,
      }),
    ),
    verifyScannedLabel: jasmine.createSpy().and.returnValue(
      of({
        matches: true,
        message: 'Outer barcode matches device serial MAUI-TEST-001',
        adbMatches: true,
        ftdiMatches: true,
        dualEndpointsMatch: true,
      }),
    ),
    saveCardLog: jasmine.createSpy().and.returnValue(
      of({
        success: true,
        savedFilePath:
          '/tmp/MAUI-TEST-001_diagnoseme_logs/smt_functional_summary.log',
        message: 'Log saved',
      }),
    ),
    getDeviceLogsStatus: jasmine.createSpy().and.returnValue(
      of({
        directoryExists: true,
        directoryPath: '/tmp/MAUI-TEST-001_diagnoseme_logs',
        logs: [],
        allRequiredLogsPresent: true,
        overallVerdict: 'PASS',
        message: '5 stage logs present',
      }),
    ),
    submitFinalManufacturingResults: jasmine.createSpy().and.returnValue(
      of({
        success: true,
        summaryFilePath:
          '/tmp/MAUI-TEST-001_diagnoseme_logs/final_results.json',
        mesTrackingId: 'MES-MAUI-TEST-001_2026-08-31_SMT_PASS',
        message: 'Saved',
      }),
    ),
  };

  const mockDialogService = {
    openFailure: jasmine.createSpy(),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MauiFunctionalSuiteComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        {provide: MauiStation2Service, useValue: mockMauiService},
        {provide: MauiDeviceMgmtService, useValue: mockDeviceMgmtService},
        {provide: MauiDialogService, useValue: mockDialogService},
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MauiFunctionalSuiteComponent);
    component = fixture.componentInstance;
    spyOn(
      component as unknown as {reloadPage: () => void},
      'reloadPage',
    ).and.stub();
    fixture.detectChanges();
  });

  it('should create in SMT mode by default', () => {
    expect(component).toBeTruthy();
    expect(component.mode).toBe('smt');
    expect(component.isFatpMode).toBeFalse();
  });

  it('should support FATP QT0 mode with barcode verification', () => {
    component.mode = 'fatp_qt0';
    expect(component.isFatpMode).toBeTrue();
  });

  it('should verify barcode in FATP mode', () => {
    component.mode = 'fatp_qt0';
    component.scannedBarcode = 'MAUI-TEST-001';
    component.verifyBarcode();

    expect(mockDeviceMgmtService.verifyScannedLabel).toHaveBeenCalled();
    expect(component.barcodeMatches).toBeTrue();
  });

  it('should run host USB check and record orientation', fakeAsync(() => {
    component.runUsbCheck();
    tick(3000);
    expect(mockMauiService.runHostOnlyTests).toHaveBeenCalled();
    expect(component.usbCheckPassed).toBeTrue();
    expect(component.card1Orientation).toBe('CC1 (895mV / 58mV)');
  }));

  it('should run host replug verification', fakeAsync(() => {
    component.card1Orientation = 'CC1 (895mV / 58mV)';
    component.runHostReplug();
    tick(3000);
    expect(mockMauiService.testHostReplug).toHaveBeenCalled();
    expect(component.replugPassed).toBeTrue();
    expect(component.card2Orientation).toBe('CC2 (60mV / 890mV)');
  }));

  it('should execute full 3-phase progressive test sequence and save logs', fakeAsync(() => {
    mockMauiService.runHostDutTests.calls.reset();
    mockMauiService.runAdbTransferTest.calls.reset();
    component.serialNumber = 'MAUI-TEST-001';
    component.adbSerial = 'MAUI-TEST-001';
    component.usbCheckPassed = true;
    component.usbStatusValue = 'PASSED';
    component.bslPassed = true;
    component.bslStatusValue = 'PASSED';
    component.resetPassed = true;
    component.resetStatusValue = 'PASSED';
    component.replugPassed = true;
    component.replugStatusValue = 'PASSED';

    // Phase 2: Host+DUT (No Charger) -> DUT 180 deg flip (No Charger)
    component.runStage3();
    tick(3000);
    expect(component.stage3Passed).toBeTrue();
    expect(component.dutNoChargerOrientation).toBe('SBU1 (Normal)');

    component.runStage2();
    tick(3000);
    expect(component.stage2Passed).toBeTrue();
    expect(mockMauiService.runHostDutTests).toHaveBeenCalledWith(
      'MAUI-TEST-001',
      'MAUI-TEST-001',
      'stage2_sbu_flip_no_charger',
      'SBU1 (Normal)',
    );

    // Phase 3: Visual LEDs (Plug PD Charger once) -> Host+DUT+Charger 20V PD
    component.ledAmberChecked = true;
    component.ledGreenChecked = true;
    component.confirmLeds();
    expect(component.ledPassed).toBeTrue();

    component.runStage1();
    tick(3000);
    expect(component.stage1Passed).toBeTrue();
    expect(mockMauiService.runHostDutTests).toHaveBeenCalledWith(
      'MAUI-TEST-001',
      'MAUI-TEST-001',
      'stage1_with_charger',
    );

    // Card 9: ADB Data Transfer Reliability Test (200 MiB default)
    component.runAdbTransfer();
    expect(mockMauiService.runAdbTransferTest).toHaveBeenCalledWith(
      'MAUI-TEST-001',
      'MAUI-TEST-001',
      0,
    );
    expect(component.adbTransferPassed).toBeTrue();
    expect(component.adbTransferStatusValue).toBe('PASSED');
    expect(component.adbTransferSizeMb).toBe(405);

    component.deviceConnected = false;
    expect(component.canSaveLogs).toBeTrue();
    component.saveLogs();
    tick(2500);
    discardPeriodicTasks();
    expect(mockDeviceMgmtService.saveCardLog).toHaveBeenCalled();
    expect(
      mockDeviceMgmtService.submitFinalManufacturingResults,
    ).toHaveBeenCalled();
    expect(component.logsSaved).toBeTrue();
  }));

  it('should pass BYPASSED stageStatuses and never mark PASS when a card is bypassed', () => {
    mockDeviceMgmtService.saveCardLog.calls.reset();
    mockDeviceMgmtService.submitFinalManufacturingResults.calls.reset();

    component.usbStatusValue = 'PASSED';
    component.replugStatusValue = 'PASSED';
    component.resetStatusValue = 'PASSED';
    component.bslStatusValue = 'PASSED';
    component.bypassLeds();
    component.stage1StatusValue = 'PASSED';
    component.stage2StatusValue = 'PASSED';
    component.stage3StatusValue = 'PASSED';
    component.adbTransferStatusValue = 'PASSED';
    component.deviceConnected = false;

    component.saveLogs();

    const saveArgs = mockDeviceMgmtService.saveCardLog.calls.mostRecent().args;
    expect(saveArgs[2]).toContain('OVERALL RESULT: PASS_WITH_BYPASS');
    const submitArgs =
      mockDeviceMgmtService.submitFinalManufacturingResults.calls.mostRecent()
        .args;
    expect(submitArgs[9]).toEqual(
      jasmine.objectContaining({
        visual_leds: 'BYPASSED',
        adb_transfer_test: 'PASSED',
      }),
    );
  });

  it('should show failure dialog and not set logsSaved on saveCardLog error', () => {
    mockDialogService.openFailure.calls.reset();
    mockDeviceMgmtService.saveCardLog.and.returnValue(
      throwError(() => new Error('disk full')),
    );
    component.deviceConnected = false;
    component.logsSaved = false;

    component.saveLogs();

    expect(component.logsSaved).toBeFalse();
    expect(component.savingLogs).toBeFalse();
    expect(mockDialogService.openFailure).toHaveBeenCalledWith(
      'Log Archival Failed',
      jasmine.any(Error),
      jasmine.any(Function),
    );
    // Restore default mock
    mockDeviceMgmtService.saveCardLog.and.returnValue(
      of({
        success: true,
        savedFilePath:
          '/tmp/MAUI-TEST-001_diagnoseme_logs/smt_functional_summary.log',
        message: 'Log saved',
      }),
    );
  });
});
