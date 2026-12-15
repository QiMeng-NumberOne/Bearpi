/*
 * Copyright (c) 2020 Nanjing Xiaoxiongpai Intelligent Technology Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <math.h>
#include "ohos_init.h"
#include "cmsis_os2.h"

#include "E53_ST1.h"
#include "wifiiot_errno.h"
#include "wifiiot_gpio.h"
#include "wifiiot_gpio_ex.h"
#include "wifiiot_pwm.h"
#include "wifiiot_uart.h"
#include "wifiiot_uart_ex.h"

gps_msg             gpsmsg;
static unsigned char gps_uart[1000];


/***************************************************************
* 函数名称: GPS_Init
* 说    明: 初始化GPS模块
* 参    数: 无
* 返 回 值: 无
***************************************************************/
void GPS_Init(void)
{

    uint32_t ret;
    WifiIotUartExtraAttr extra_attr = {0};

    WifiIotUartAttribute uart_attr = {

        // Official E53_ST1 GPS module uses 9600.  Keep the baud that produces
        // readable '$GPRMC/$GNRMC' NMEA on the raw debug line.
        .baudRate = 9600,

        //data_bits: 8bits
        .dataBits = 8,
        .stopBits = 1,
        .parity = 0,
    };

    /* Never let a silent GPS block the MQTT/GPS worker forever. */
    extra_attr.rxBlock = WIFI_IOT_UART_BLOCK_STATE_NONE_BLOCK;

    //Initialize uart driver
    ret = UartInit(WIFI_IOT_UART_IDX_1, &uart_attr, &extra_attr);
    if (ret != WIFI_IOT_SUCCESS)
    {
        printf("Failed to init uart! Err code = %d\n", ret);
        return;
    }
    
}

/***************************************************************
* 函数名称: Init_E53_ST1
* 说    明: 初始化E53_ST1扩展板
* 参    数: 无
* 返 回 值: 无
***************************************************************/
void Init_E53_ST1(void)
{
    GpioInit();                                                           //初始化GPIO
    IoSetFunc(WIFI_IOT_IO_NAME_GPIO_8, WIFI_IOT_IO_FUNC_GPIO_8_PWM1_OUT); //设置GPIO_8引脚复用功能为PWM
    GpioSetDir(WIFI_IOT_IO_NAME_GPIO_8, WIFI_IOT_GPIO_DIR_OUT);           //设置GPIO_8引脚为输出模式
    PwmInit(WIFI_IOT_PWM_PORT_PWM1);                                      //初始化PWM1端口

    IoSetFunc(WIFI_IOT_IO_NAME_GPIO_4, WIFI_IOT_IO_FUNC_GPIO_4_GPIO);     //设置GPIO_4引脚复用功能为GPIO
    GpioSetDir(WIFI_IOT_IO_NAME_GPIO_4, WIFI_IOT_GPIO_DIR_OUT);           //设置GPIO_4引脚为输出模式
    GpioSetOutputVal(WIFI_IOT_IO_NAME_GPIO_4, 0);

    IoSetFunc(WIFI_IOT_IO_NAME_GPIO_2, WIFI_IOT_IO_FUNC_GPIO_2_GPIO);     //设置GPIO_2引脚复用功能为GPIO
    GpioSetDir(WIFI_IOT_IO_NAME_GPIO_2, WIFI_IOT_GPIO_DIR_OUT);           //设置GPIO_2引脚为输出模式
    GpioSetOutputVal(WIFI_IOT_IO_NAME_GPIO_2, 0);

	GPS_Init();
}

/***************************************************\
* 函数名称: NMEA_Comma_Pos
*	函数功能：从buf里面得到第cx个逗号所在的位置
*	输入值：
*	返回值：0~0xFE，代表逗号所在位置的便宜
*				 	0xFF，代表不存在第cx个逗号
\***************************************************/

uint8_t NMEA_Comma_Pos(uint8_t *buf,uint8_t cx)
{
	uint8_t *p = buf;
	while(cx)
	{
		if(*buf=='*'||*buf<' '||*buf>'z')return 0xFF;
		if(*buf==',')cx--;
		buf++;
	}
	return buf-p;
}
/***************************************************\
* 函数名称: NMEA_Pow
*	函数功能：返回m的n次方值
*	输入值：底数m和指数n
*	返回值：m^n
\***************************************************/
uint32_t NMEA_Pow(uint8_t m,uint8_t n)
{
	uint32_t result = 1;
	while(n--)result *= m;
	return result;
}
/***************************************************\
* 函数名称: NMEA_Str2num
*	函数功能：str数字转换为（int）数字，以','或者'*'结束
*	输入值：buf，数字存储区
*				 	dx，小数点位数，返回给调用函数
*	返回值：转换后的数值
\***************************************************/
int NMEA_Str2num(uint8_t *buf,uint8_t*dx)
{
	uint8_t *p = buf;
	uint32_t ires = 0,fres = 0;
	uint8_t ilen = 0,flen = 0,i;
	uint8_t mask = 0;
	int res;
	while(1)
	{
		if(*p=='-'){mask |= 0x02;p++;}//说明有负数
		if(*p==','||*p=='*')break;//遇到结束符
		if(*p=='.'){mask |= 0x01;p++;}//遇到小数点
		else if(*p>'9'||(*p<'0'))//数字不在0和9之内，说明有非法字符
		{
			ilen = 0;
			flen = 0;
			break;
		}
		if(mask&0x01)flen++;//小数点的位数
		else ilen++;//str长度加一
		p++;//下一个字符
	}
	if(mask&0x02)buf++;//移到下一位，除去负号
	for(i=0;i<ilen;i++)//得到整数部分数据
	{
		ires += NMEA_Pow(10,ilen-1-i)*(buf[i]-'0');
	}
	if(flen>5)flen=5;//最多取五位小数
	*dx = flen;
	for(i=0;i<flen;i++)//得到小数部分数据
	{
		fres +=NMEA_Pow(10,flen-1-i)*(buf[ilen+1+i]-'0');
	}
	res = ires*NMEA_Pow(10,flen)+fres;
	if(mask&0x02)res = -res;
	return res;
}
/***************************************************\
* 函数名称: NMEA_BDS_GPRMC_Analysis
*	函数功能：解析GPRMC信息
*	输入值：gpsx,NMEA信息结构体
*				 buf：接收到的GPS数据缓冲区首地址
\***************************************************/
static int nmea_checksum_ok(const char *line)
{
    const char *star;
    unsigned int expected = 0;
    unsigned char sum = 0;
    const char *p;

    if (line[0] != '$') {
        return 0;
    }
    star = strrchr(line, '*');
    if (star == NULL || star[1] == '\0') {
        return 0;
    }
    if (sscanf(star + 1, "%2x", &expected) != 1) {
        return 0;
    }
    for (p = line + 1; p < star; p++) {
        sum ^= (unsigned char)(*p);
    }
    return sum == (unsigned char)expected;
}

uint8_t NMEA_BDS_GPRMC_Analysis(gps_msg *gpsmsg,uint8_t *buf)
{
	uint8_t *p4,dx;			 
	uint8_t posx;     
	uint32_t temp;	   
	float rs;  

	if (!nmea_checksum_ok((const char *)buf)) {
		return 0;
	}
	p4=(uint8_t*)strstr((const char *)buf,"$GPRMC");
	if(p4 == NULL) {
		p4=(uint8_t*)strstr((const char *)buf,"$GNRMC");
	}
	if(p4 == NULL || p4 != buf) {
		return 0;
	}
	/* field 2: A = valid fix, V = invalid fix */
	posx=NMEA_Comma_Pos(p4,2);
	if(posx==0XFF || *(p4+posx)!='A') {
		return 0;
	}
	posx=NMEA_Comma_Pos(p4,3);								//得到纬度
	if(posx==0XFF) {
		return 0;
	}
	temp=NMEA_Str2num(p4+posx,&dx);		 	 
	gpsmsg->latitude_bd=temp/NMEA_Pow(10,dx+2);	//得到°
	rs=temp%NMEA_Pow(10,dx+2);				//得到'		 
	gpsmsg->latitude_bd=gpsmsg->latitude_bd*NMEA_Pow(10,5)+(rs*NMEA_Pow(10,5-dx))/60;//转换为° 
	posx=NMEA_Comma_Pos(p4,4);								//南纬还是北纬 
	if(posx!=0XFF)gpsmsg->nshemi_bd=*(p4+posx);					 
	posx=NMEA_Comma_Pos(p4,5);								//得到经度
	if(posx==0XFF) {
		return 0;
	}
	temp=NMEA_Str2num(p4+posx,&dx);		 	 
	gpsmsg->longitude_bd=temp/NMEA_Pow(10,dx+2);	//得到°
	rs=temp%NMEA_Pow(10,dx+2);				//得到'		 
	gpsmsg->longitude_bd=gpsmsg->longitude_bd*NMEA_Pow(10,5)+(rs*NMEA_Pow(10,5-dx))/60;//转换为° 
	posx=NMEA_Comma_Pos(p4,6);								//东经还是西经
	if(posx!=0XFF)gpsmsg->ewhemi_bd=*(p4+posx);	
	if(gpsmsg->latitude_bd==0 || gpsmsg->longitude_bd==0) {
		return 0;
	}
	return 1;
}

/***************************************************************
* 函数名称: E53_ST1_Read_Data
* 说    明: 获取GPS经纬度信息（持续接收、按行拼包、校验和校验）
* 参    数: 无
* 返 回 值: 无
***************************************************************/
static char gps_line[128];
static int gps_line_len = 0;

static void gps_feed_bytes(const unsigned char *data, int len, gps_msg *out, int *got)
{
	int i;
	char c;

	for (i = 0; i < len; i++) {
		c = (char)data[i];
		/* A new '$' starts a new sentence; drop any leftover garbage. */
		if (c == '$') {
			gps_line_len = 0;
		}
		if (gps_line_len < (int)(sizeof(gps_line) - 1)) {
			gps_line[gps_line_len++] = c;
		} else {
			gps_line_len = 0;
			continue;
		}
		if (c == '\n') {
			gps_line[gps_line_len] = '\0';
			/* Strip trailing \r\n. */
			while (gps_line_len > 0 &&
			       (gps_line[gps_line_len - 1] == '\r' || gps_line[gps_line_len - 1] == '\n')) {
				gps_line[--gps_line_len] = '\0';
			}
			if (NMEA_BDS_GPRMC_Analysis(out, (uint8_t *)gps_line) == 1) {
				*got = 1;
			}
			gps_line_len = 0;
		}
	}
}

void E53_ST1_Read_Data(E53_ST1_Data_TypeDef *ReadData)
{	
    int read_len;
    int got = 0;
    static int gps_debug_counter = 0;

    if (ReadData == NULL) {
        return;
    }
    {
        unsigned char empty = 1;
        if (UartIsBufEmpty(WIFI_IOT_UART_IDX_1, &empty) != WIFI_IOT_SUCCESS || empty) {
            ReadData->Longitude = 0.0f;
            ReadData->Latitude = 0.0f;
            ReadData->Valid = 0;
            return;
        }
    }
    memset(gps_uart, 0, sizeof(gps_uart));
    read_len = UartRead(WIFI_IOT_UART_IDX_1, gps_uart, sizeof(gps_uart) - 1);
    if (read_len <= 0) {
        gps_debug_counter++;
        if (gps_debug_counter % 30 == 1) {
            printf("ST1 GPS: no UART data yet\r\n");
        }
        ReadData->Longitude = 0.0f;
        ReadData->Latitude = 0.0f;
        ReadData->Valid = 0;
        return;
    }
    gps_uart[read_len] = '\0';
    gps_feed_bytes(gps_uart, read_len, &gpsmsg, &got);
    if (!got) {
        gps_debug_counter++;
        if (gps_debug_counter % 30 == 1) {
            int i;
            printf("ST1 GPS raw(%d):", read_len);
            for (i = 0; i < read_len && i < 80; i++) {
                printf(" %02X", gps_uart[i]);
            }
            printf("\r\n");
        }
        ReadData->Longitude = 0.0f;
        ReadData->Latitude = 0.0f;
        ReadData->Valid = 0;
        return;
    }
    ReadData->Longitude = (float)((float)gpsmsg.longitude_bd / 100000);
    if (gpsmsg.ewhemi_bd == 'W') {
        ReadData->Longitude = -ReadData->Longitude;
    }
    ReadData->Latitude = (float)((float)gpsmsg.latitude_bd / 100000);
    if (gpsmsg.nshemi_bd == 'S') {
        ReadData->Latitude = -ReadData->Latitude;
    }
    ReadData->Valid = 1;
}

/***************************************************************
* 函数名称: Beep_StatusSet
* 说    明: 蜂鸣器报警与否
* 参    数: status,ENUM枚举的数据
*									OFF,蜂鸣器
*									ON,开蜂鸣器
* 返 回 值: 无
***************************************************************/
void Beep_StatusSet(E53_ST1_Status_ENUM status)
{
    if (status == ON)
        PwmStart(WIFI_IOT_PWM_PORT_PWM1, 20000, 40000); //输出不同占空比的PWM波
    if (status == OFF)
        PwmStop(WIFI_IOT_PWM_PORT_PWM1);
}
